/* Logic grid state (pure, no DOM; importable from Node).
   state = { v, puzzleId, revealed: boolean[] (per cell), order: cell[] (reveal order), mistakes, helps,
             elapsed (ms), started, status: 'playing' | 'won' | 'gaveup' }
   Rules: the start cell is revealed from the beginning. A guess on a locked cell reveals it when right and counts a
   mistake when wrong. A revealed team shows its hint (puzzle.clues[team]). A hint is validated (used up) once every
   cell it refers to is revealed. Only the guess / help / give-up functions change the state. */

export const STATE_VERSION = 2;
export const HELP_PENALTY_SECONDS = 60;

export function createState(puzzle) {
  return {
    v: STATE_VERSION,
    puzzleId: puzzle.id,
    revealed: puzzle.cells.map((_, c) => c === puzzle.start),
    order: [puzzle.start],
    mistakes: 0,
    helps: 0,
    elapsed: 0,
    started: false,
    status: 'playing',
  };
}

/** A saved state is used only when it has this format, belongs to this puzzle and has the right shape; else null. */
export function restoreState(saved, puzzle) {
  if (!saved || saved.v !== STATE_VERSION || saved.puzzleId !== puzzle.id) return null;
  if (!Array.isArray(saved.revealed) || saved.revealed.length !== puzzle.cells.length || !Array.isArray(saved.order)) return null;
  if (!saved.revealed[puzzle.start]) return null;
  return saved;
}

const playing = (s) => s.status === 'playing';
const open = (s, cell) => {
  const revealed = s.revealed.slice();
  revealed[cell] = true;
  return { ...s, revealed, order: [...s.order, cell], started: true };
};

/** Guess the team of a locked cell. Returns { state, correct }: a wrong guess only adds a mistake. */
export function guess(s, puzzle, cell, teamId) {
  if (!playing(s) || s.revealed[cell] || !puzzle.cells.includes(teamId)) return { state: s, correct: false };
  if (puzzle.cells[cell] === teamId) return { state: open(s, cell), correct: true };
  return { state: { ...s, mistakes: s.mistakes + 1, started: true }, correct: false };
}

/** Help: reveals the first locked cell (row-major) for one minute. Null when nothing is left to reveal. */
export function revealCell(s) {
  if (!playing(s)) return null;
  const cell = s.revealed.indexOf(false);
  if (cell < 0) return null;
  return { ...open(s, cell), helps: s.helps + 1 };
}

/** Gives up: every cell is revealed (the solution shows). */
export function giveUp(s) {
  const rest = s.revealed.flatMap((r, c) => (r ? [] : [c]));
  return { ...s, revealed: s.revealed.map(() => true), order: [...s.order, ...rest], status: 'gaveup' };
}

export function markWon(s) {
  return { ...s, status: 'won' };
}

export const isSolved = (s) => s.revealed.every(Boolean);
export const foundCount = (s) => s.revealed.filter(Boolean).length;

/**
 * Hints visible now: every hint of every revealed team, in the order the teams were found. A hint is validated (used
 * up) once every cell it refers to is revealed; validated hints go last. index = position among the cell's hints.
 */
export function hintsOf(s, puzzle) {
  const all = s.order.flatMap((cell) => (puzzle.clues[puzzle.cells[cell]] ?? []).map((clue, index) => ({
    cell,
    index,
    team: puzzle.cells[cell],
    text: { en: clue.en, fr: clue.fr, de: clue.de },
    refs: clue.cells,
    // highlighted cells: the ones the text names, plus referenced cells already found (never a hidden team's cell)
    marks: [...new Set([...(clue.marks ?? []), ...clue.cells.filter((c) => s.revealed[c])])],
    validated: clue.cells.every((c) => s.revealed[c]),
  })));
  return [...all.filter((h) => !h.validated), ...all.filter((h) => h.validated)];
}

/** Seconds that count for the ranking: time + 1 minute per help. */
export function rankedSeconds(s) {
  return Math.round(s.elapsed / 1000) + HELP_PENALTY_SECONDS * s.helps;
}

/** Longest time one timer tick may add (ms): a safety net for a sleep that gives no visibilitychange. */
export const MAX_TICK_MS = 2000;

/**
 * Milliseconds one tick adds to the playing time. Nothing counts while the page is hidden (a phone asleep, a
 * background tab), and a tick adds at most MAX_TICK_MS.
 */
export function tickDelta({ now, last, visible }) {
  if (!visible) return 0;
  const delta = now - last;
  if (!(delta > 0)) return 0;
  return Math.min(delta, MAX_TICK_MS);
}

/** m:ss (or h:mm:ss from one hour). */
export function fmtTime(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export function shareText({ sportName, dateKey, seconds, mistakes, helps }) {
  return `Daily Games · Logic grid ${sportName} ${dateKey} ✅ in ${fmtTime(seconds)} · ${mistakes} mistakes · ${helps} help${helps === 1 ? '' : 's'}`;
}
