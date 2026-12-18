/* Mystery player logic. Pure (no DOM, no fetch): importable from Node tests.
   The answer comes from ctx.rng only, so the daily puzzle is the same for everyone. */

import { pick } from '../../engine/seed.js';

export const MAX_GUESSES = 8;
export const HINT_AFTER = 4;
/** Daily answers need at least this many famous players, else the pool widens to fame ≥ 50. */
export const MIN_DAILY_POOL = 10;

const SQUARE = { ok: '🟩', close: '🟨', bad: '⬛', na: '⬛' };

/** Players a daily (fame ≥ 70, else ≥ 50) or practice (fame ≥ 40) answer is drawn from. */
export function answerPool(data, mode = 'daily') {
  const players = data.players.filter((p) => p.name && p.stints?.length);
  const fame = (p) => p.fame ?? 0;
  if (mode === 'practice') return players.filter((p) => fame(p) >= 40);
  const famous = players.filter((p) => fame(p) >= 70);
  return famous.length >= MIN_DAILY_POOL ? famous : players.filter((p) => fame(p) >= 50);
}

export function pickAnswer(data, rng, mode = 'daily') {
  let pool = answerPool(data, mode);
  if (!pool.length) pool = data.players.filter((p) => p.name);
  if (!pool.length) throw new Error('no players');
  return pick(rng, pool);
}

/** Compares a guessed player with the answer, attribute by attribute. */
export function evaluateGuess(guess, answer, data, attrs) {
  return attrs.map((a) => {
    const c = a.compare(guess, answer, data);
    return { key: a.key, numeric: !!a.numeric, status: c.status, dir: c.dir ?? null, display: a.value(guess, data) };
  });
}

export const isWin = (guess, answer) => guess.id === answer.id;

/** The attribute revealed by the hint: first by hintRank that the answer has data for. */
export function hintFor(answer, data, attrs) {
  return attrs
    .filter((a) => a.hintRank != null && a.value(answer, data) != null)
    .sort((x, y) => x.hintRank - y.hintRank)[0] ?? null;
}

/** One line per guess of coloured squares, after a header line. guessRows: array of evaluateGuess() results. */
export function shareText({ sportName, puzzleNo, guessRows, won, hinted, max = MAX_GUESSES }) {
  const score = won ? `${guessRows.length}/${max}` : `X/${max}`;
  const head = `Daily Games · Mystery player ${sportName} #${puzzleNo} ${score}${hinted ? ' 💡' : ''}`;
  const lines = guessRows.map((row) => row.map((c) => SQUARE[c.status] ?? SQUARE.bad).join(''));
  return [head, ...lines].join('\n');
}

/** The object passed to ctx.finish (the summary node is added by the page). */
export function buildResult({ answer, guessRows, won, hinted, puzzleNo, sportName }) {
  const result = {
    won,
    score: won ? guessRows.length : 'X',
    higherIsBetter: false,
    answer: answer.name,
    shareText: shareText({ sportName, puzzleNo, guessRows, won, hinted }),
  };
  if (won) result.numeric = guessRows.length;
  return result;
}
