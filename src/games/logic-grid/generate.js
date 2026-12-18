/* Logic-grid puzzle generation (pure; run at build time by scripts/puzzles/logic-grid.js, and by the tests).
   1. random layout, with a few attribute sets and sometimes an alphabetical row planted so that set clues exist;
   2. every true candidate clue for that layout is built (clues.js);
   3. greedy: add the candidate that prunes the most until the solver finds exactly one solution;
   4. prune / fill to a clue count of 75–90 % of the tiles (10–25 % of tiles have no clue);
   5. verify uniqueness once more and that the unique solution is the layout. */

import { shuffle } from '../../engine/seed.js';
import { buildProblem, extendProblem, enumerate, propagatedSize } from './solver.js';
import { buildSets, makeCandidates, nickRanks } from './clues.js';

const range = (n) => Array.from({ length: n }, (_, i) => i);

/* Multipliers on the greedy score (lower score wins): direct pins are kept rare, relational clues are preferred. */
const KIND_COST = {};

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
    if (planted >= 2) break;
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

let lastFail = "";
function fail(why) { lastFail = why; return null; }
export const failureReason = () => lastFail;

function attempt({ id, pool, players, rows, cols, rng }) {
  const N = rows * cols;
  const sets = buildSets(pool, players, rows, cols);
  const { cellOf, teamAt } = makeLayout(pool, sets, rows, cols, rng);
  const cands = makeCandidates({ rows, cols, ents: pool, sets, cellOf, rng });
  const T = Math.round(N * (0.75 + 0.15 * rng())); // target clue count

  // greedy: each step adds the candidate that leaves the fewest options, until the solution is unique
  let base = buildProblem(rows, cols, []);
  let chosen = []; // { c, subj }
  const used = new Set();
  const usedSubj = new Set();
  const freeSubjects = () => range(N).filter((t) => !usedSubj.has(t));
  for (;;) {
    const cnt = enumerate(base, { limit: 2 }).count;
    if (cnt === -1) return fail("solver budget exhausted");
    if (cnt === 1) break;
    if (cnt === 0) throw new Error(`${id}: layout contradicts its own clues`);
    // "X is in C1" pins a team directly: keep them rare so that most clues are relational
    const atMax = Math.max(2, Math.round(0.3 * N));
    const atUsed = chosen.filter((e) => e.c.kind === 'at').length;
    const avail = cands.filter((c) => !used.has(c)
      && !(c.kind === 'at' && atUsed >= atMax)
      && (c.subj < 0 ? usedSubj.size < N : !usedSubj.has(c.subj)));
    if (!avail.length) return fail("candidate clues ran out");
    let best = null, bestM = Infinity;
    for (const c of shuffle(rng, avail).slice(0, 60)) {
      const m0 = propagatedSize(extendProblem(base, c.cons));
      const m = m0 < 0 ? m0 : m0 * (KIND_COST[c.kind] ?? 1); // direct pins (at, notAt) are weaker clues: prefer relations
      if (m >= 0 && m < bestM) { bestM = m; best = c; }
    }
    if (!best) return fail("no candidate improves the grid");
    const subj = best.subj >= 0 ? best.subj : (() => { const f = freeSubjects(); return f[Math.floor(rng() * f.length)]; })();
    used.add(best);
    usedSubj.add(subj);
    chosen.push({ c: best, subj });
    base = extendProblem(base, best.cons);
    if (chosen.length > N) return fail("needed more clues than tiles");
  }

  const consOf = (list) => list.flatMap((e) => e.c.cons);
  // prune down to the target while the solution stays unique
  for (const e of shuffle(rng, chosen.slice())) {
    if (chosen.length <= T) break;
    const trial = chosen.filter((x) => x !== e);
    if (enumerate(buildProblem(rows, cols, consOf(trial)), { limit: 2 }).count === 1) chosen = trial;
  }
  // fill up to the target with true clues (adding clues never breaks uniqueness)
  if (chosen.length < T) {
    const usedC = new Set(chosen.map((e) => e.c));
    let usedS = new Set(chosen.map((e) => e.subj));
    for (const c of shuffle(rng, cands)) {
      if (chosen.length >= T) break;
      if (usedC.has(c)) continue;
      let subj = c.subj;
      if (subj < 0) {
        const f = range(N).filter((t) => !usedS.has(t));
        if (!f.length) break;
        subj = f[Math.floor(rng() * f.length)];
      } else if (usedS.has(subj)) continue;
      usedC.add(c);
      usedS.add(subj);
      chosen.push({ c, subj });
    }
  }

  const fin = enumerate(buildProblem(rows, cols, consOf(chosen)), { limit: 2, budget: 2e6, keep: true });
  if (fin.count !== 1) return fail("solution not unique after pruning");
  if (!fin.solutions[0].every((cell, t) => cell === cellOf[t])) return fail("unique solution differs from layout");

  const cells = new Array(N);
  for (let c = 0; c < N; c++) cells[c] = pool[teamAt[c]].id;
  const clues = {};
  for (const e of chosen) clues[pool[e.subj].id] = e.c.text;
  const puzzle = { id, rows, cols, cells, clues };
  const kinds = {};
  for (const e of chosen) kinds[e.c.kind] = (kinds[e.c.kind] ?? 0) + 1;
  return { puzzle, cons: consOf(chosen), stats: { clues: chosen.length, unclued: N - chosen.length, kinds } };
}

/**
 * Generates one puzzle. pool: entities (see clues.js) with rows*cols entries; players: Player records (optional).
 * Returns { puzzle, cons, stats } or null after `attempts` failed layouts.
 */
export function generatePuzzle({ id, pool, players = [], rows, cols, rng, attempts = 12 }) {
  if (pool.length !== rows * cols) throw new Error(`${id}: pool has ${pool.length} teams, grid is ${rows}x${cols}`);
  for (let a = 0; a < attempts; a++) {
    const res = attempt({ id, pool, players, rows, cols, rng });
    if (res) return res;
  }
  return null;
}
