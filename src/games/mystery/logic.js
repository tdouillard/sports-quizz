/* Mystery player logic. Pure (no DOM, no fetch): importable from Node tests.
   The answer comes from ctx.rng only, so the daily puzzle is the same for everyone. */

import { pick } from '../../engine/seed.js';

/** Hints a player may use per game. Each one reveals one attribute not yet found. */
export const MAX_HINTS = 3;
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

/** Attribute keys that some guess already matched exactly (status 'ok'). guessRows: evaluateGuess() results. */
export function foundKeys(guessRows) {
  return new Set(guessRows.flat().filter((c) => c.status === 'ok').map((c) => c.key));
}

/**
 * The next hint: the attribute with the lowest hintRank that the answer has data for, that no guess has matched
 * yet (foundKeys) and that was not hinted already (hintedKeys). Returns the attribute, or null when none is left.
 */
export function hintFor(answer, data, attrs, foundKeysIn = [], hintedKeys = []) {
  const found = new Set(foundKeysIn), hinted = new Set(hintedKeys);
  return attrs
    .filter((a) => a.hintRank != null && !found.has(a.key) && !hinted.has(a.key) && a.value(answer, data) != null)
    .sort((x, y) => x.hintRank - y.hintRank)[0] ?? null;
}

/**
 * Header line, then one line of coloured squares per guess. The score is the number of guesses, with no
 * maximum; a given-up game gets the same header, its last line just has no all-green row.
 */
export function shareText({ sportName, puzzleNo, guessRows, hints = 0 }) {
  const n = guessRows.length;
  const head = `Daily Games · Mystery player ${sportName} #${puzzleNo} ${n} ${n === 1 ? 'guess' : 'guesses'}${hints ? ` 💡×${hints}` : ''}`;
  const lines = guessRows.map((row) => row.map((c) => SQUARE[c.status] ?? SQUARE.bad).join(''));
  return [head, ...lines].join('\n');
}

/** The object passed to ctx.finish (the summary node is added by the page). Score = number of guesses. */
export function buildResult({ answer, guessRows, won, hints = 0, puzzleNo, sportName }) {
  const result = {
    won,
    score: guessRows.length,
    higherIsBetter: false,
    answer: answer.name,
    shareText: shareText({ sportName, puzzleNo, guessRows, hints }),
  };
  // only a win ranks as a best; a given-up game records no numeric result
  if (won) result.numeric = guessRows.length;
  return result;
}
