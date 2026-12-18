/* Logic grid game state (pure, no DOM; importable from Node).
   state = { puzzleId, cells: (teamId|null)[], locked: boolean[], tray: teamId[], checks, hints, elapsed (ms),
             started, status: 'playing' | 'won' | 'gaveup' }
   Invariant: every team id of the puzzle is either in cells or in tray. Cells hold solution-independent placements;
   only the checks and hints look at puzzle.cells (the solution, row-major). */

export const MAX_CHECKS = 3;
export const HINT_PENALTY_SECONDS = 60;

export function createState(puzzle, trayOrder = puzzle.cells) {
  const N = puzzle.cells.length;
  return {
    puzzleId: puzzle.id,
    cells: new Array(N).fill(null),
    locked: new Array(N).fill(false),
    tray: trayOrder.slice(),
    checks: 0,
    hints: 0,
    elapsed: 0,
    started: false,
    status: 'playing',
  };
}

const playing = (s) => s.status === 'playing';

/** Puts a tray tile (or a tile moved from another cell) into `cell`. A tile already there goes back to the tray,
    or into the source cell when the move was a swap. */
export function placeTile(s, teamId, cell) {
  if (!playing(s) || s.locked[cell]) return s;
  const from = s.cells.indexOf(teamId);
  if (from === cell) return s;
  if (from >= 0 && s.locked[from]) return s;
  const cells = s.cells.slice();
  const tray = s.tray.filter((x) => x !== teamId);
  if (from >= 0) cells[from] = null;
  const occupant = cells[cell];
  cells[cell] = teamId;
  if (occupant) {
    if (from >= 0) cells[from] = occupant;
    else tray.push(occupant);
  }
  return { ...s, cells, tray, started: true };
}

/** Moves the tile of `from` to `to` (swap when `to` is taken). */
export function moveTile(s, from, to) {
  const id = s.cells[from];
  if (!id) return s;
  return placeTile(s, id, to);
}

/** Sends the tile of `cell` back to the tray. */
export function returnTile(s, cell) {
  if (!playing(s) || s.locked[cell] || !s.cells[cell]) return s;
  const cells = s.cells.slice();
  const id = cells[cell];
  cells[cell] = null;
  return { ...s, cells, tray: [...s.tray, id] };
}

export function correctCount(s, puzzle) {
  let n = 0;
  puzzle.cells.forEach((id, c) => { if (s.cells[c] === id) n++; });
  return n;
}

export const isSolved = (s, puzzle) => correctCount(s, puzzle) === puzzle.cells.length;

/** One check: the number of correct tiles, and the state with one check used. */
export function check(s, puzzle) {
  return { state: { ...s, checks: s.checks + 1 }, correct: correctCount(s, puzzle) };
}

/**
 * Hint: the first wrong cell (row-major) receives its correct team and is locked. Returns the new state, or null
 * when nothing is left to hint.
 */
export function applyHint(s, puzzle) {
  if (!playing(s)) return null;
  const c = puzzle.cells.findIndex((id, i) => s.cells[i] !== id);
  if (c < 0) return null;
  const id = puzzle.cells[c];
  const cells = s.cells.slice();
  const locked = s.locked.slice();
  const tray = s.tray.filter((x) => x !== id);
  const from = cells.indexOf(id);
  if (from >= 0) cells[from] = null;
  const occupant = cells[c];
  cells[c] = id;
  if (occupant) {
    if (from >= 0) cells[from] = occupant;
    else tray.push(occupant);
  }
  locked[c] = true;
  return { ...s, cells, locked, tray, hints: s.hints + 1, started: true };
}

/** Gives up: every cell shows the solution, all locked. */
export function reveal(s, puzzle) {
  return { ...s, cells: puzzle.cells.slice(), locked: puzzle.cells.map(() => true), tray: [], status: 'gaveup' };
}

export function markWon(s) {
  return { ...s, status: 'won' };
}

/** Seconds that count for the ranking: time + 1 minute per hint. */
export function rankedSeconds(s) {
  return Math.round(s.elapsed / 1000) + HINT_PENALTY_SECONDS * s.hints;
}

/** m:ss (or h:mm:ss from one hour). */
export function fmtTime(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export function shareText({ sportName, weekKey, seconds, checks, hints }) {
  return `Daily Games · Logic grid ${sportName} ${weekKey} ✅ in ${fmtTime(seconds)} · ${checks} checks · ${hints} hints`;
}
