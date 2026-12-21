/* Logic-grid puzzle generation (pure; run at build time by scripts/puzzles/logic-grid.js, and by the tests).
   A puzzle is a chain of deductions a player can follow from one revealed cell:
   1. random layout, with a few attribute sets planted on lines so that line clues exist (clues.js);
   2. every true candidate clue for that layout is built (clues.js). A candidate names the cells of the teams it
      constrains (refs: the hint is used up once they are all found) and the cells it names (marks: highlighted);
   3. a random start cell is revealed. Its team carries 2 hints that narrow the grid, then (if nothing is pinned yet) a
      third one that pins a cell;
   4. repeat: deduce (solver.deduce) from the revealed cells and ALL hints collected so far. Every team it pins is
      revealed in a new wave, and shows all its hints. On a stall, one hint is added to a revealed team: the best one
      that pins a cell; if none, one hint that narrows the grid, then one that pins.
   Rules checked while building:
   - a hint, taken alone with what the player knows when it is shown (the teams revealed in its carrier's wave), pins no
     cell: deductions come from combining hints;
   - at most MAX_OPEN hints are open (shown and not used up) at any time; replaying the chain confirms it;
   - a team carries at most MAX_HINTS hints;
   - the solution is unique given the hints and the start cell, and replaying the chain reaches every cell. */

import { shuffle } from '../../engine/seed.js';
import { buildProblem, extendProblem, enumerate, deduce } from './solver.js';
import { buildSets, makeCandidates, nickRanks } from './clues.js';

const range = (n) => Array.from({ length: n }, (_, i) => i);

export const MAX_HINTS = 3; // per team: hints gather on a few tiles, the others show no hint button
export const MAX_OPEN = 6; // hints shown and not used up at the same time (the hint list stays short)
const START_HINTS = 2; // the start tile gets 2 narrowing hints before its first pin
const PLANTED = 4; // attribute sets made true on a line in the layout (set clues only exist when their members line up)
const SAMPLE_OWNED = 160; // relational candidates evaluated per stall
const SAMPLE_SHARED = 200; // shared (set, cell, superlative) candidates evaluated per stall
const MAX_NARROW = 2; // narrowing hints a stall may add before its pin (big grids need two hints to combine)
const KIND_COST = { lineOf: 1.3, corner: 1.3, above: 1.2, sameLine: 1.2, nearAttr: 1.15 }; // multipliers on the score (lower wins)
const PLAYER_COST = 1.8; // player career clues ("X played for…", "All of X's teams…") are trivia: they lose most ties
export const MAX_PLAYER_HINTS = 4; // per grid
const INITIAL_COST = 4; // name-initial sets are trivia: last resort
const THEME = new Set(['setIn', 'setNo', 'setSame']); // set clues on lines (conference, division, city, tags…)
const isInitial = (c) => (c.set ?? '').startsWith('initial:');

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
  for (const S of shuffle(rng, sets.filter((s) => s.line))) {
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
    // alphabetical row: sort the teams of one row by nick (the layout only; no clue needs it)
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

/**
 * Walks the path a player follows: the start (team, cell) is revealed, pinned teams are revealed in waves, and every
 * revealed team brings all its hints (chain.hints: Map team → [{ cons, refs }]). visit(reveal, known) is called at
 * each wave (reveal: Map team → cell, known: Set of revealed cells). Returns true when every cell gets revealed.
 */
function walk({ rows, cols, start, hints }, visit) {
  const reveal = new Map([[start.team, start.cell]]);
  for (;;) {
    visit(reveal, new Set(reveal.values()));
    const cons = [...reveal.keys()].flatMap((t) => (hints.get(t) ?? []).flatMap((h) => h.cons));
    const r = deduce(buildProblem(rows, cols, cons), reveal);
    if (!r) return false;
    if (!r.pins.size) break;
    for (const [t, c] of r.pins) reveal.set(t, c);
  }
  return reveal.size === rows * cols;
}

/** True when the chain reaches every cell by deduction. */
export function replayChain(chain) {
  return walk(chain, () => {});
}

/** Most hints a player sees open at once along the chain (hints of revealed teams that still name a hidden cell). */
export function peakOpen(chain) {
  let peak = 0;
  walk(chain, (reveal, known) => {
    let open = 0;
    for (const t of reveal.keys()) {
      for (const h of chain.hints.get(t) ?? []) if (h.refs.some((c) => !known.has(c))) open++;
    }
    peak = Math.max(peak, open);
  });
  return peak;
}

function attempt({ id, pool, players, rows, cols, rng }) {
  const N = rows * cols;
  const sets = buildSets(pool, players, rows, cols);
  const { cellOf, teamAt } = makeLayout(pool, sets, rows, cols, rng);
  const cands = makeCandidates({ rows, cols, ents: pool, sets, cellOf });
  const shared = cands.filter((c) => c.subj < 0); // set clues, superlatives: any revealed team can carry them
  const owned = new Map(); // subject team → its own relational clues
  for (const c of cands) {
    if (c.subj >= 0) { if (!owned.has(c.subj)) owned.set(c.subj, []); owned.get(c.subj).push(c); }
  }

  const reveal = new Map(); // team → cell (known for sure)
  const known = new Set(); // revealed cells
  const wave = new Map(); // team → number of the wave that revealed it
  const snaps = []; // snaps[w] = reveal after wave w: what the player knows when the hints of that wave show
  const hints = new Map(); // team → [candidate] (at most MAX_HINTS)
  const commits = []; // [{ team, c }] in commit order
  const used = new Set();
  const recent = []; // kinds of the last commits
  let base = buildProblem(rows, cols, []);
  let waveNo = 0;

  const count = (u) => hints.get(u)?.length ?? 0;
  const useful = (c) => !used.has(c) && c.refs.some((x) => !known.has(x));
  const openNow = () => commits.filter(({ c }) => c.refs.some((x) => !known.has(x))).length;
  // the revealed team with room for a hint that was revealed most recently (ties: fewest hints) carries shared hints
  const carrierFor = () => [...reveal.keys()]
    .filter((u) => count(u) < MAX_HINTS)
    .sort((a, b) => (wave.get(b) - wave.get(a)) || (count(a) - count(b)))[0];
  /* Open hints the player would see at each wave if c joined u's hints: a hint shows from its carrier's wave, so it is
     counted at every wave from there to now. True when no wave goes over MAX_OPEN. */
  const knownAt = (w) => new Set(snaps[w].values());
  const capOK = (u, c) => {
    const from = wave.get(u);
    const list = [...commits, { team: u, c }];
    for (let w = from; w <= waveNo; w++) {
      const k = w === waveNo ? known : knownAt(w);
      let open = 0;
      for (const h of list) if (wave.get(h.team) <= w && h.c.refs.some((x) => !k.has(x))) open++;
      if (open > MAX_OPEN) return false;
    }
    return true;
  };
  const aloneOK = (u, c) => {
    const r = deduce(buildProblem(rows, cols, c.cons), snaps[wave.get(u)]);
    return !!r && r.pins.size === 0;
  };
  const score = (c, r) => {
    const pinned = new Set(r.pins.values());
    const soon = c.refs.every((x) => known.has(x) || pinned.has(x)); // validated by this very wave
    let s = r.size * (KIND_COST[c.kind] ?? 1) * (isInitial(c) ? INITIAL_COST : 1) * (c.player ? PLAYER_COST : 1) * (soon ? 1 : 1.25);
    if (recent.slice(-2).includes(c.kind)) s *= 1.5; // variety
    return s * (1 + 0.1 * rng());
  };
  /* Best eligible hint. needPin: it must pin a cell with the hints so far; else it must leave fewer than `cur` options. */
  const pickHint = (needPin, cur) => {
    if (openNow() >= MAX_OPEN) return null;
    const playerFull = commits.filter(({ c }) => c.player).length >= MAX_PLAYER_HINTS;
    const pool = shuffle(rng, [...reveal.keys()]
      .filter((u) => count(u) < MAX_HINTS)
      .flatMap((u) => (owned.get(u) ?? []).filter(useful).map((c) => ({ u, c })))).slice(0, SAMPLE_OWNED);
    const carrier = carrierFor();
    if (carrier !== undefined) {
      pool.push(...shuffle(rng, shared.filter(useful)).slice(0, SAMPLE_SHARED).map((c) => ({ u: carrier, c })));
    }
    let best = null, bestS = Infinity;
    for (const { u, c } of pool) {
      if (count(u) >= MAX_HINTS || !useful(c) || (playerFull && c.player)) continue;
      const r = deduce(extendProblem(base, c.cons), reveal);
      if (!r) continue;
      if (needPin ? r.pins.size === 0 : r.size >= cur) continue;
      if (!aloneOK(u, c) || !capOK(u, c)) continue;
      const s = score(c, r);
      if (s < bestS) { bestS = s; best = { u, c }; }
    }
    return best;
  };
  const commit = (u, c) => {
    used.add(c);
    hints.set(u, [...(hints.get(u) ?? []), c]);
    base = extendProblem(base, c.cons);
    commits.push({ team: u, c });
    recent.push(c.kind);
  };
  const revealTeam = (t) => { reveal.set(t, cellOf[t]); known.add(cellOf[t]); wave.set(t, waveNo); };

  const startCell = Math.floor(rng() * N);
  const startTeam = teamAt[startCell];
  revealTeam(startTeam);
  snaps[0] = new Map(reveal);

  // the start carries 2 narrowing hints, then a third one that pins a cell if the two do not
  for (let i = 0; i < START_HINTS; i++) {
    const cur = deduce(base, reveal)?.size ?? Infinity;
    const p = pickHint(false, cur);
    if (!p) return fail('start team: no hint narrows the grid');
    commit(p.u, p.c);
  }
  if (!deduce(base, reveal)?.pins.size) {
    const p = pickHint(true, Infinity);
    if (!p) return fail('start cell unlocks nothing with 3 hints');
    commit(p.u, p.c);
  }

  for (let guard = 0; ; guard++) {
    if (guard > 6 * N) return fail('chain did not converge');
    const r = deduce(base, reveal);
    if (!r) return fail('contradiction');
    if (r.pins.size) {
      waveNo++;
      for (const [t, c] of r.pins) {
        if (c !== cellOf[t]) return fail('a deduction contradicts the layout');
        revealTeam(t);
      }
      snaps[waveNo] = new Map(reveal);
      continue;
    }
    if (reveal.size === N) break;
    let p = pickHint(true, r.size);
    for (let k = 0; !p && k < MAX_NARROW; k++) {
      const cur = deduce(base, reveal)?.size ?? r.size;
      const narrow = pickHint(false, cur);
      if (!narrow) return fail('stuck: no hint narrows the grid or unlocks a cell');
      commit(narrow.u, narrow.c);
      p = pickHint(true, deduce(base, reveal)?.size ?? cur);
    }
    if (!p) return fail('stuck: no hint unlocks a cell');
    commit(p.u, p.c);
  }

  // what the player knows: the hints and the revealed start cell (a given, not a deduction)
  const startFact = { type: 'un', t: startTeam, allow: Uint8Array.from({ length: N }, (_, c) => (c === startCell ? 1 : 0)) };
  const allHints = commits.map(({ c }) => c);
  const cons = [startFact, ...allHints.flatMap((c) => c.cons)];
  const fin = enumerate(buildProblem(rows, cols, cons), { limit: 2, budget: 2e6, keep: true });
  if (fin.count !== 1) return fail('solution not unique');
  if (!fin.solutions[0].every((cell, t) => cell === cellOf[t])) return fail('unique solution differs from layout');

  const chain = {
    rows, cols,
    start: { team: startTeam, cell: startCell },
    hints: new Map([...hints].map(([u, list]) => [u, list.map((c) => ({ cons: c.cons, refs: c.refs }))])),
  };
  if (!replayChain(chain)) return fail('chain replay failed');
  const maxOpen = peakOpen(chain);
  if (maxOpen > MAX_OPEN) return fail(`${maxOpen} hints open at once`);

  const cells = new Array(N);
  for (let c = 0; c < N; c++) cells[c] = pool[teamAt[c]].id;
  const clues = {};
  for (const [u, list] of hints) {
    clues[pool[u].id] = list.map((c) => ({ ...c.text, cells: c.refs.slice(), marks: c.marks.slice() }));
  }
  // the names the player sees on tiles and in clues (the same nicks the clue texts were written with)
  const nicks = Object.fromEntries(pool.map((e) => [e.id, e.nick]));
  const puzzle = { id, rows, cols, start: startCell, cells, nicks, clues };
  const kinds = {};
  for (const c of allHints) kinds[c.kind] = (kinds[c.kind] ?? 0) + 1;
  const theme = allHints.filter((c) => THEME.has(c.kind)).length;
  const initial = allHints.filter(isInitial).length;
  // the hints in the order they were committed, with what the player knows when they show (for the tests)
  const timeline = commits.map(({ team, c }) => ({
    team, kind: c.kind, cons: c.cons, refs: c.refs.slice(), known: snaps[wave.get(team)],
  }));
  return {
    puzzle, cons, chain, timeline,
    stats: { clues: allHints.length, teams: hints.size, theme, initial, kinds, startHints: count(startTeam), maxOpen },
  };
}

/**
 * Generates one puzzle. pool: entities (see clues.js) with rows*cols entries; players: Player records (optional).
 * Returns { puzzle, cons, chain, timeline, stats } or null after `attempts` failed layouts. `cons` is what the player
 * knows (hints + start cell); `chain` replays the deduction path.
 */
export function generatePuzzle({ id, pool, players = [], rows, cols, rng, attempts = 40 }) {
  if (pool.length !== rows * cols) throw new Error(`${id}: pool has ${pool.length} teams, grid is ${rows}x${cols}`);
  for (let a = 0; a < attempts; a++) {
    const res = attempt({ id, pool, players, rows, cols, rng });
    if (res) return res;
  }
  return null;
}
