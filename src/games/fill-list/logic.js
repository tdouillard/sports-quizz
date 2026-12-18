/* Fill the list: pure logic, no DOM, no fetch (importable from Node tests).
   A List (docs/DATA.md) has rows. A row is filled when one of its accepted names, or its answer cell text,
   is typed. Matching uses norm() from engine/text.js: case, accents, punctuation and spacing never matter. */

import { norm } from '../../engine/text.js';
import { pick } from '../../engine/seed.js';

export const SQUARES = 10;

/** One list, chosen with the seeded rng (daily: the same list for everyone today). */
export function pickList(lists, rng) {
  if (!Array.isArray(lists) || lists.length === 0) throw new Error('fill-list: no list');
  return pick(rng, lists);
}

/** Map norm(name) → row indexes (ascending). Accepted names plus the answer cell's own text. */
export function buildIndex(list) {
  const index = new Map();
  list.rows.forEach((row, i) => {
    const names = [...(row.accept ?? []), row.cells?.[list.answerCol ?? 1]];
    for (const name of names) {
      const key = norm(name);
      if (!key) continue;
      const hits = index.get(key);
      if (!hits) index.set(key, [i]);
      else if (hits[hits.length - 1] !== i) hits.push(i);
    }
  });
  return index;
}

/** Game state: { list, index, found: Set<rowIndex> }. `found` (saved progress) keeps only valid row indexes. */
export function newGame(list, found = []) {
  const rows = list.rows.length;
  return {
    list,
    index: buildIndex(list),
    found: new Set(found.filter((i) => Number.isInteger(i) && i >= 0 && i < rows)),
  };
}

/**
 * Tries one typed answer. Fills every unfilled row that accepts it and returns their indexes (ascending).
 * Mutates state.found; returns [] when nothing new matches (already found rows never fill twice).
 */
export function tryAnswer(state, input) {
  const key = norm(input);
  if (!key) return [];
  const hits = state.index.get(key);
  if (!hits) return [];
  const fresh = hits.filter((i) => !state.found.has(i));
  for (const i of fresh) state.found.add(i);
  return fresh;
}

export const isWon = (state) => state.found.size === state.list.rows.length;

/** m:ss (minutes not padded), for share texts and summaries. */
export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** mm:ss (padded), for the countdown. */
export function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** A compact bar of SQUARES tiles, green share proportional to found/total. */
export function squares(found, total) {
  const on = total > 0 ? Math.round((SQUARES * found) / total) : 0;
  return '🟩'.repeat(on) + '⬛'.repeat(SQUARES - on);
}

/** Share text: "Daily Games · Fill the list <Sport> #<n>", then "<List> found/total ⏱ elapsed", then the bar. */
export function shareText({ sportLabel, puzzleNo, title, found, total, elapsedSec }) {
  return `Daily Games · Fill the list ${sportLabel} #${puzzleNo}\n${title} ${found}/${total} ⏱ ${formatTime(elapsedSec)}\n${squares(found, total)}`;
}
