/* Cross grid logic (pure, no DOM): grid generation from data + rng, answer checking, solo and two-player rules,
   scoring, share text. Importable from Node (tests). Cells are indexed 0..8, row-major: cell = row * 3 + col. */

import { buildCriteria } from './criteria.js';
import { weightedPick } from '../../engine/seed.js';

export const MAX_GUESSES = 9;
export const DAILY_FAME = 60;
const WIN_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

/* Relaxation ladder: the daily rules first (≥3 valid per cell, ≥1 of them fame ≥60, no criterion covering more than
   40% of the players). Small data sets (fixtures, early sports) fall through to looser levels. */
const LADDER = [
  { minValid: 3, famous: 1, fame: DAILY_FAME, maxShare: 0.4, tries: 250 },
  { minValid: 3, famous: 1, fame: 50, maxShare: 0.6, tries: 250 },
  { minValid: 2, famous: 1, fame: 40, maxShare: 1, tries: 250 },
  { minValid: 1, famous: 0, fame: 0, maxShare: 1, tries: 400 },
];

export const cellRC = (i) => [Math.floor(i / 3), i % 3];

/** Bipartite matching (Kuhn): one distinct player per cell. Returns player indexes per cell, or null. */
function assignDistinct(cellMembers) {
  const owner = new Map(); // player index → cell
  const augment = (cell, seen) => {
    for (const p of cellMembers[cell]) {
      if (seen.has(p)) continue;
      seen.add(p);
      if (!owner.has(p) || augment(owner.get(p), seen)) {
        owner.set(p, cell);
        return true;
      }
    }
    return false;
  };
  for (let i = 0; i < cellMembers.length; i++) if (!augment(i, new Set())) return null;
  const solution = new Array(cellMembers.length);
  for (const [p, cell] of owner) solution[cell] = p;
  return solution;
}

/* Facts a criterion refers to: 'champion with Lakers' refers to the honour and to the team, so it cannot share
   a grid with either of them (they would overlap almost completely). */
const refsOf = (c) => (c.id.startsWith('honteam:')
  ? [`hon:${c.id.split(':')[1]}`, `team:${c.id.split(':')[2]}`]
  : [c.id]);

function attempt(pool, rng, level, data) {
  const N = data.players.length;
  const rows = [];
  const cols = [];
  const kinds = new Set();
  // rows and columns alternate; a criterion never appears twice; two 'position' criteria never cross
  for (let slot = 0; slot < 6; slot++) {
    const onRows = slot % 2 === 0;
    const side = onRows ? rows : cols;
    const other = onRows ? cols : rows;
    const chosenSoFar = [...rows, ...cols];
    const taken = new Set(chosenSoFar.map((x) => x.id));
    const refs = new Set(chosenSoFar.flatMap(refsOf));
    const otherHasPosition = other.some((x) => x.kind === 'position');
    // only criteria that already cross every criterion of the other side with enough players (sparse data such as
    // hundreds of small LoL teams would otherwise almost never give a full grid)
    const otherSets = other.map((x) => x.set ?? (x.set = new Set(x.members)));
    const crossesAll = (x) => otherSets.every((s) => {
      let n = 0;
      for (const i of x.members) if (s.has(i) && ++n >= level.minValid) return true;
      return false;
    });
    const cands = pool.filter((x) => !taken.has(x.id)
      && !refsOf(x).some((r) => refs.has(r))
      && x.members.length <= N * level.maxShare
      && !(x.kind === 'position' && otherHasPosition)
      && crossesAll(x));
    if (!cands.length) return null;
    // prefer kinds not used yet, and bigger criteria (more possible answers)
    const chosen = weightedPick(rng, cands, (x) => (kinds.has(x.kind) ? 1 : 3) * Math.sqrt(x.members.length));
    side.push(chosen);
    kinds.add(chosen.kind);
  }

  const fame = (i) => data.players[i].fame ?? 0;
  const cellMembers = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const colSet = new Set(cols[c].members);
      const members = rows[r].members.filter((i) => colSet.has(i));
      if (members.length < level.minValid) return null;
      members.sort((a, b) => fame(b) - fame(a) || a - b);
      if (members.filter((i) => fame(i) >= level.fame).length < level.famous) return null;
      cellMembers.push(members);
    }
  }
  const solution = assignDistinct(cellMembers);
  if (!solution) return null;

  const id = (i) => data.players[i].id;
  return {
    rows,
    cols,
    cells: cellMembers.map((m) => ({ ids: m.map(id), top: m.slice(0, 3).map(id) })),
    solution: solution.map(id),
    sig: `${rows.map((x) => x.id).join(',')}|${cols.map((x) => x.id).join(',')}`,
    level: LADDER.indexOf(level),
  };
}

/**
 * Builds a 3×3 grid for `data` (see docs/DATA.md) using only `rng`. Same data + same rng state → same grid.
 * Returns { rows, cols (criteria), cells: [{ ids (fame desc), top (3 most famous) }] × 9, solution (ids, distinct),
 * sig, level } or null when no grid fits the rules.
 */
export function makePuzzle(data, rng, { year = new Date().getUTCFullYear() } = {}) {
  const pool = buildCriteria(data, { year });
  if (pool.length < 6 || data.players.length < 9) return null;
  for (const level of LADDER) {
    for (let a = 0; a < level.tries; a++) {
      const puzzle = attempt(pool, rng, level, data);
      if (puzzle) return puzzle;
    }
  }
  return null;
}

/** True when `player` fits both the row and the column of `cell`. */
export function isValidAnswer(puzzle, cell, player) {
  const [r, c] = cellRC(cell);
  return !!player && puzzle.rows[r].test(player) && puzzle.cols[c].test(player);
}

/* ===== state: plain JSON, saved as progress for daily puzzles =====
   { v, mode: 'solo'|'duo', sig, cells: [{ pid, owner, miss: [pid] }] × 9, used: [pid], guesses, turn: 'X'|'O',
     winner: null|'X'|'O'|'draw', finished } */

export function newState(puzzle, mode = 'solo') {
  return {
    v: 1, mode, sig: puzzle.sig,
    cells: Array.from({ length: 9 }, () => ({ pid: null, owner: null, miss: [] })),
    used: [], guesses: 0, turn: 'X', winner: null, finished: false,
  };
}

export const filledCount = (state) => state.cells.filter((c) => c.pid).length;

/** Owner of a complete line in a two-player state, or 'draw' when the board is full, or null. */
export function duoWinner(state) {
  for (const line of WIN_LINES) {
    const [a, b, c] = line.map((i) => state.cells[i].owner);
    if (a && a === b && b === c) return a;
  }
  return filledCount(state) === 9 ? 'draw' : null;
}

/** Indexes of the winning line in a two-player state (for highlighting), or null. */
export function winningLine(state) {
  return WIN_LINES.find((line) => {
    const [a, b, c] = line.map((i) => state.cells[i].owner);
    return a && a === b && b === c;
  }) ?? null;
}

/**
 * One guess in `cell`. Returns { state, ok, error } with error in
 * 'finished' | 'filled' | 'unknown' | 'used' | 'tried'. Never mutates the input state.
 * Solo: a right answer fills the cell; a wrong one uses a guess and the player stays open for other cells. Placed
 * players are used once (excluded from the grid); players already tried for this cell are refused there.
 * Two players: every guess passes the turn; a right one claims the cell for the player whose turn it was.
 */
export function guess(state, puzzle, data, cell, pid) {
  if (state.finished) return { state, ok: false, error: 'finished' };
  if (state.cells[cell].pid) return { state, ok: false, error: 'filled' };
  const player = data.playerById.get(pid);
  if (!player) return { state, ok: false, error: 'unknown' };
  if (state.used.includes(pid)) return { state, ok: false, error: 'used' };
  if (state.mode === 'solo' && state.cells[cell].miss.includes(pid)) return { state, ok: false, error: 'tried' };

  const ok = isValidAnswer(puzzle, cell, player);
  const next = JSON.parse(JSON.stringify(state));
  const nc = next.cells[cell];
  next.guesses += 1;
  if (next.mode === 'solo') {
    if (ok) { nc.pid = pid; next.used.push(pid); } else nc.miss.push(pid);
    if (filledCount(next) === 9 || next.guesses >= MAX_GUESSES) next.finished = true;
  } else {
    next.used.push(pid);
    if (ok) { nc.pid = pid; nc.owner = state.turn; }
    next.turn = state.turn === 'X' ? 'O' : 'X';
    next.winner = duoWinner(next);
    if (next.winner) next.finished = true;
  }
  return { state: next, ok, error: null };
}

/** Ends the game now (solo). Cells still empty are revealed by the view. */
export function giveUp(state) {
  return { ...JSON.parse(JSON.stringify(state)), finished: true };
}

/** { filled, rarity, won, correct[9] }. rarity = Σ over filled cells of (100 − fame): higher = rarer picks. */
export function score(state, data) {
  const correct = state.cells.map((c) => !!c.pid);
  const filled = correct.filter(Boolean).length;
  const rarity = state.cells.reduce((sum, c) => (c.pid ? sum + (100 - (data.playerById.get(c.pid)?.fame ?? 0)) : sum), 0);
  return { filled, rarity, won: filled === 9, correct };
}

/** Share text: title line + 3 lines of ✅ / ❌ squares, one line per row. */
export function shareText({ sportName, puzzleNo, state, data }) {
  const s = score(state, data);
  const lines = [0, 1, 2].map((r) => [0, 1, 2].map((c) => (s.correct[r * 3 + c] ? '✅' : '❌')).join(''));
  return [`Daily Games · Cross grid ${sportName} #${puzzleNo} ${s.filled}/9 · rarity ${s.rarity}`, ...lines].join('\n');
}
