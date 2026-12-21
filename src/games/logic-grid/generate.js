/* Logic-grid puzzle generation (pure; run at build time by scripts/puzzles/logic-grid.js, and by the tests).
   A puzzle is a chain of deductions a player can follow from one revealed cell:
   1. random layout, with a few attribute sets and sometimes an alphabetical row planted so that set clues exist;
   2. every true candidate clue for that layout is built (clues.js). Alphabetical clues are left out: they are lazy
      constraints that propagation cannot use to pin a cell;
   3. a random start cell is revealed. Its team carries 2–3 hints, chosen so that they combine into the first deduction;
   4. repeat: deduce (solver.deduce) from the revealed cells and ALL hints collected so far. Every team it pins is
      revealed (and shows all its hints). When nothing is pinned (a stall), hints are added to revealed teams:
      first theme clues (set clues: conference, division, city…) that narrow the grid, as long as they keep narrowing;
      then, if still nothing is pinned, one relational clue that pins a cell, and a direct pin only as a last resort.
      A team carries at most MAX_HINTS hints, and some revealed teams carry none;
   5. checks: the solution is unique given what the player knows (the hints and the start cell), and replaying the
      chain reaches every cell. */

import { shuffle } from '../../engine/seed.js';
import { buildProblem, extendProblem, enumerate, deduce } from './solver.js';
import { buildSets, makeCandidates, nickRanks } from './clues.js';

const range = (n) => Array.from({ length: n }, (_, i) => i);

const MAX_HINTS = 3; // per team: hints gather on a few tiles, the others show no hint button
const START_HINTS = 2; // the start tile gets 2 hints before its first pin; the last slot stays free for that pin
const THEME = new Set(['setIn', 'setNo', 'setSame']); // set clues: attributes (conference, division, city, tags…)
const THEME_MAX = 0; // set clues added per stall before a pin is tried: 0 = only clues that pin a cell (fewer hints per grid)
const PLANTED = 4; // attribute sets made true in the layout (sets only give clues when their members line up) // theme clues added per stall before a pin is tried
const SAMPLE = 30; // relational candidates evaluated per team and step
const COST = { at: 3, notAt: 1.5 }; // multipliers on the score (lower wins); other kinds cost 1
/* Name-initial sets ("whose name starts with M") are trivia, not team attributes: they are left out of the theme pass
   and only used as a last resort, at this multiplier. */
const isInitial = (c) => c.key.startsWith('initial:');
const notInitial = (c) => !isInitial(c);
const INITIAL_COST = 4;

function makeLayout(ents, sets, rows, cols, rng) {
  const N = rows * cols;
  const rank = nickRanks(ents);
  const teamAt = shuffle(rng, range(N)); // teamAt[cell] = team
  const cellOf = new Array(N);
  teamAt.forEach((t, c) => { cellOf[t] = c; });
  const swap = (c1, c2) => {
    const t1 = teamAt[c1], t2 = teamAt[c2];
    teamAt[c1] = t2; teamAt[c2] = t1;
    cellOf[t1] = c2; cellOf[t2] = c1;
  };
  let planted = 0;
  for (const S of shuffle(rng, sets)) {
    if (planted >= PLANTED) break;
    if (rng() < 0.4) continue;
    const n = S.members.length;
    const canRow = n <= cols, canCol = n <= rows;
    if (!canRow && !canCol) continue;
    const row = canRow && (!canCol || rng() < 0.5);
    const idx = Math.floor(rng() * (row ? rows : cols));
    const line = row ? range(cols).map((k) => idx * cols + k) : range(rows).map((r) => r * cols + idx);
    const targets = line.slice(0, n);
    const inSet = new Set(S.members);
    for (const m of S.members) {
      if (targets.includes(cellOf[m])) continue;
      const free = targets.find((c) => !inSet.has(teamAt[c]));
      swap(cellOf[m], free);
    }
    planted++;
  }
  if (rng() < 0.5) {
    // alphabetical row: sort the teams of one row by nick
    const R = Math.floor(rng() * rows);
    const rowCells = range(cols).map((k) => R * cols + k);
    const rowTeams = rowCells.map((c) => teamAt[c]).sort((a, b) => rank[a] - rank[b]);
    rowCells.forEach((cell, k) => {
      const want = rowTeams[k];
      if (teamAt[cell] !== want) swap(cellOf[want], cell);
    });
  }
  return { cellOf, teamAt };
}

let lastFail = '';
function fail(why) { lastFail = why; return null; }
export const failureReason = () => lastFail;

/* Cells a clue talks about (what the player highlights and validates). A set clue names a line (row / column) or its
   members: "All East teams are in row B" → row B; "No East team is in column 1" → column 1; "share the same row" → members. */
function refsOf(c, cellOf) {
  const cellsWhere = (mask, v) => range(mask.length).filter((x) => mask[x] === v);
  if (c.kind === 'setIn') return cellsWhere(c.cons[0].allow, 1);
  if (c.kind === 'setNo') return cellsWhere(c.cons[0].allow, 0);
  // "X is in row B" points at the whole row (the mask of the named team's line), not only at X's cell
  if (c.kind === 'lineOf') return cellsWhere(c.cons[0].allow, 1);
  // "same row" / "same column" clues point at the whole line, like "is in row B"
  if (c.lineCells) return c.lineCells.slice();
  return [...new Set(c.cons.flatMap((k) => (k.type === 'un' ? [cellOf[k.t]] : [cellOf[k.a], cellOf[k.b]])))].sort((a, b) => a - b);
}

/* Cells the player may see highlighted before solving anything: only what the clue text itself names. "X is in
   column 3" → column 3, "X is not in B2" → B2, "X is in a corner" → the corners, "Y shares X's row" → X's row (X is
   found). Never a hidden team's own cell: "X is touching Y" or "X is above Y" mark nothing (refs found later light up). */
function marksOf(c) {
  const cellsWhere = (mask, v) => Array.from(mask.keys()).filter((x) => mask[x] === v);
  if (['at', 'lineOf', 'corner', 'setIn'].includes(c.kind)) return cellsWhere(c.cons[0].allow, 1);
  if (['notAt', 'setNo'].includes(c.kind)) return cellsWhere(c.cons[0].allow, 0);
  if (c.kind === 'sameLine') return c.lineCells.slice();
  return [];
}

/**
 * Replays the path a player follows: the start (team, cell) is revealed, pinned teams are revealed in turn, and every
 * revealed team brings all its hints (hints: Map team → constraint list). True when every cell gets revealed.
 */
export function replayChain({ rows, cols, start, hints }) {
  const reveal = new Map([[start.team, start.cell]]);
  for (;;) {
    const cons = [...reveal.keys()].flatMap((t) => hints.get(t) ?? []);
    const r = deduce(buildProblem(rows, cols, cons), reveal);
    if (!r) return false;
    if (!r.pins.size) break;
    for (const [t, c] of r.pins) reveal.set(t, c);
  }
  return reveal.size === rows * cols;
}

function attempt({ id, pool, players, rows, cols, rng }) {
  const N = rows * cols;
  const sets = buildSets(pool, players, rows, cols);
  const { cellOf, teamAt } = makeLayout(pool, sets, rows, cols, rng);
  const cands = makeCandidates({ rows, cols, ents: pool, sets, cellOf, rng })
    .filter((c) => c.kind !== 'alpha' && c.cons.every((k) => k.type !== 'lazy'));
  for (const c of cands) c.refs = refsOf(c, cellOf);
  const shared = cands.filter((c) => c.subj < 0); // set clues: any revealed team can carry them
  const owned = new Map(); // subject team → its own relational clues
  for (const c of cands) {
    if (c.subj >= 0) { if (!owned.has(c.subj)) owned.set(c.subj, []); owned.get(c.subj).push(c); }
  }

  const reveal = new Map(); // team → cell (known for sure)
  const revealedCells = new Set();
  const hints = new Map(); // team → [candidate] (at most MAX_HINTS)
  const used = new Set();
  let base = buildProblem(rows, cols, []);

  const revealTeam = (t) => { reveal.set(t, cellOf[t]); revealedCells.add(cellOf[t]); };
  const count = (u) => hints.get(u)?.length ?? 0;
  const capacity = () => [...reveal.keys()].filter((u) => count(u) < MAX_HINTS);
  const freeSlots = () => [...reveal.keys()].reduce((n, u) => n + MAX_HINTS - count(u), 0);
  const commit = (u, c) => {
    used.add(c);
    hints.set(u, [...(hints.get(u) ?? []), c]);
    base = extendProblem(base, c.cons);
  };
  // a hint is useful only while it still mentions a cell that is not revealed yet
  const useful = (c) => !used.has(c) && c.refs.some((x) => !revealedCells.has(x));
  // the revealed team that already carries the most hints (ties: first revealed) takes the next set clue: hints gather
  // on a few teams, so most cells show no hint button at all (the player has to work the rest out)
  const subjectFor = () => capacity().sort((a, b) => count(b) - count(a))[0];
  const score = (r, c) => r.size * (COST[c.kind] ?? 1) * (isInitial(c) ? INITIAL_COST : 1);
  /* Last resort before a direct pin: a name-initial set that pins a cell, carried by the team with the fewest hints. */
  const lastResortSet = () => {
    if (!capacity().length) return null;
    const c = bestShared(true, isInitial);
    return c ? { u: subjectFor(), c } : null;
  };

  /* Best set clue for the board: one that narrows the grid (theme pass), or one that pins a cell (needPin). `keep`
     filters the sets: by default name-initial sets are left out. */
  const bestShared = (needPin, keep = notInitial) => {
    const cur = deduce(base, reveal)?.size ?? Infinity;
    let best = null, bestS = Infinity;
    for (const c of shared) {
      if (!useful(c) || !keep(c)) continue;
      const r = deduce(extendProblem(base, c.cons), reveal);
      if (!r || (needPin ? !r.pins.size : r.size >= cur)) continue;
      const s = score(r, c);
      if (s < bestS) { bestS = s; best = c; }
    }
    return best;
  };
  /* Best relational clue (of the given teams) that pins a cell; direct pins only when allowAt is set. */
  const bestOwned = (teams, { needPin, allowAt }) => {
    let best = null, bestS = Infinity;
    for (const u of teams) {
      if (count(u) >= MAX_HINTS) continue; // a full team takes no more hints (start pin included)
      const all = (owned.get(u) ?? []).filter((c) => useful(c) && (allowAt || c.kind !== 'at'));
      const rel = shuffle(rng, all.filter((c) => c.kind !== 'at')).slice(0, SAMPLE);
      for (const c of [...rel, ...all.filter((x) => x.kind === 'at')]) {
        const r = deduce(extendProblem(base, c.cons), reveal);
        if (!r || (needPin && !r.pins.size)) continue;
        const s = score(r, c);
        if (s < bestS) { bestS = s; best = { u, c }; }
      }
    }
    return best;
  };

  const startCell = Math.floor(rng() * N);
  const startTeam = teamAt[startCell];
  revealTeam(startTeam);
  // the start carries 2–3 hints, combined into the first deduction; one slot stays in reserve for a pin
  const addStartHint = () => {
    const b = bestShared(false);
    if (b) { commit(startTeam, b); return true; }
    const o = bestOwned([startTeam], { needPin: false, allowAt: false });
    if (o) { commit(startTeam, o.c); return true; }
    return false;
  };
  const pinsNow = () => deduce(base, reveal).pins.size > 0;
  while (count(startTeam) < 2) if (!addStartHint()) break;
  while (count(startTeam) < START_HINTS && !pinsNow()) if (!addStartHint()) break;
  if (count(startTeam) < 2) return fail('start team has too few usable hints');
  if (!pinsNow()) {
    const pin = bestOwned([startTeam], { needPin: true, allowAt: false }) ?? lastResortSet()
      ?? bestOwned([startTeam], { needPin: true, allowAt: true });
    if (!pin) return fail('start cell unlocks nothing');
    commit(pin.u, pin.c);
  }

  for (let guard = 0; ; guard++) {
    if (guard > 6 * N) return fail('chain did not converge');
    const r = deduce(base, reveal);
    if (!r) return fail('contradiction');
    if (r.pins.size) {
      for (const [t] of r.pins) revealTeam(t);
      continue;
    }
    if (reveal.size === N) break;
    // stall, theme pass: add set clues while they narrow the grid, until one pins a cell
    // (one hint slot is kept in reserve for the relational pass, which always has a pin to offer)
    let progressed = false;
    for (let k = 0; k < THEME_MAX && freeSlots() > 1; k++) {
      const b = bestShared(false);
      if (!b) break;
      commit(subjectFor(), b);
      if (deduce(base, reveal).pins.size) { progressed = true; break; }
    }
    if (progressed) continue;
    // stall, relational pass: a clue that pins a cell (relations first, a direct pin last)
    const pick = bestOwned(capacity(), { needPin: true, allowAt: false }) ?? lastResortSet()
      ?? bestOwned(capacity(), { needPin: true, allowAt: true });
    if (!pick) return fail('stuck: no hint unlocks a cell');
    commit(pick.u, pick.c);
  }

  // what the player knows: the hints and the revealed start cell (a given, not a deduction)
  const startFact = { type: 'un', t: startTeam, allow: new Uint8Array(N).map((_, c) => (c === startCell ? 1 : 0)) };
  const allHints = [...hints.values()].flat();
  const cons = [startFact, ...allHints.flatMap((c) => c.cons)];
  const fin = enumerate(buildProblem(rows, cols, cons), { limit: 2, budget: 2e6, keep: true });
  if (fin.count !== 1) return fail('solution not unique');
  if (!fin.solutions[0].every((cell, t) => cell === cellOf[t])) return fail('unique solution differs from layout');

  const chain = {
    rows, cols,
    start: { team: startTeam, cell: startCell },
    hints: new Map([...hints].map(([u, list]) => [u, list.flatMap((c) => c.cons)])),
  };
  if (!replayChain(chain)) return fail('chain replay failed');

  const cells = new Array(N);
  for (let c = 0; c < N; c++) cells[c] = pool[teamAt[c]].id;
  const clues = {};
  for (const [u, list] of hints) clues[pool[u].id] = list.map((c) => ({ ...c.text, cells: c.refs.slice(), marks: marksOf(c) }));
  // the names the player sees on tiles and in clues (the same nicks the clue texts were written with)
  const nicks = Object.fromEntries(pool.map((e) => [e.id, e.nick]));
  const puzzle = { id, rows, cols, start: startCell, cells, nicks, clues };
  const kinds = {};
  for (const c of allHints) kinds[c.kind] = (kinds[c.kind] ?? 0) + 1;
  const theme = allHints.filter((c) => THEME.has(c.kind)).length;
  const initial = allHints.filter(isInitial).length;
  return {
    puzzle, cons, chain,
    stats: { clues: allHints.length, teams: hints.size, theme, initial, kinds, startHints: count(startTeam) },
    trace: { start: startTeam, startCell, reveals: [...reveal.keys()] },
  };
}

/**
 * Generates one puzzle. pool: entities (see clues.js) with rows*cols entries; players: Player records (optional).
 * Returns { puzzle, cons, chain, stats } or null after `attempts` failed layouts. `cons` is what the player knows
 * (hints + start cell); `chain` replays the deduction path.
 */
export function generatePuzzle({ id, pool, players = [], rows, cols, rng, attempts = 12 }) {
  if (pool.length !== rows * cols) throw new Error(`${id}: pool has ${pool.length} teams, grid is ${rows}x${cols}`);
  for (let a = 0; a < attempts; a++) {
    const res = attempt({ id, pool, players, rows, cols, rng });
    if (res) return res;
  }
  return null;
}
