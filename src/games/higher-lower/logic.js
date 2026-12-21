/* "Higher or lower" run logic: metric choice, the chain of players, answer check, streak and share text.
   Pure (no DOM), importable from Node tests. Only ctx.rng gives randomness, so the daily run is the same for everyone. */

import { pick } from '../../engine/seed.js';
import { MIN_POOL, metricsFor, metricValue } from './metrics.js';

export const DAILY_LENGTH = 30; // a daily run is perfect after 30 correct answers
export const WIN_STREAK = 10; // a daily run counts as won from this streak
export const EQUAL_CAP = 0.2; // at most 20 % of the pairs may have identical values

/**
 * Career facts shown on a card: first and last season, positions and clubs (names, in career order, no repeats).
 * to is null while the career is still running (open). Null when the player has no dated career.
 */
export function careerOf(p, teamById) {
  const stints = Array.isArray(p.stints) ? p.stints.filter((s) => Number.isFinite(s.from)) : [];
  if (!stints.length) return null;
  const open = stints.some((s) => s.to == null);
  return {
    from: Math.min(...stints.map((s) => s.from)),
    to: open ? null : Math.max(...stints.map((s) => s.to)),
    positions: Array.isArray(p.positions) ? p.positions : [],
    clubs: [...new Set(stints.map((s) => s.teamId))].map((id) => teamById?.get(id)?.name ?? id),
  };
}

/**
 * Entries { id, name, nationality, value, career } for one metric. Daily prefers famous players (fame ≥ 50), then
 * widens to ≥ 30 and to everyone when there are too few; practice starts at ≥ 30.
 */
export function buildPool(players, metric, ctx, mode = 'daily') {
  const steps = mode === 'practice' ? [30, 0] : [50, 30, 0];
  let entries = [];
  for (const min of steps) {
    entries = [];
    for (const p of players) {
      if ((p.fame ?? 0) < min) continue;
      const value = metricValue(metric, p, ctx);
      if (value != null) {
        entries.push({
          id: p.id, name: p.name, nationality: p.nationality?.[0] ?? null, value, career: careerOf(p, ctx.teamById),
        });
      }
    }
    if (entries.length >= MIN_POOL) break;
  }
  return entries;
}

/**
 * A run: a metric chosen by the rng among those the data supports, and a chain of players. next() returns the next
 * entry: no player twice in a row, a player is reused only after the pool is nearly used up, and identical values
 * stay under EQUAL_CAP of the pairs. Returns null when no metric has enough players.
 */
export function createRun({ players, sport, mode = 'daily', rng, refYear, editions = [], teamById = null }) {
  const ctx = { refYear, editions, teamById };
  const ready = [];
  for (const metric of metricsFor(sport)) {
    const pool = buildPool(players, metric, ctx, mode);
    if (pool.length >= MIN_POOL) ready.push({ metric, pool });
  }
  if (!ready.length) return null;
  const { metric, pool } = pick(rng, ready);
  return { metric, pool, next: makeChain(pool, rng).next };
}

export function makeChain(pool, rng) {
  const used = new Set();
  let last = null;
  let pairs = 0;
  let equal = 0;
  return {
    next() {
      if (used.size >= pool.length - 1) used.clear();
      const notLast = (c) => !last || c.id !== last.id;
      const fresh = pool.filter((c) => !used.has(c.id) && notLast(c));
      // Preference order: unused and within the equal-value cap; unused; anyone but the last player.
      const withinCap = (c) => !last || c.value !== last.value || equal + 1 <= EQUAL_CAP * (pairs + 1);
      let list = fresh.filter(withinCap);
      if (!list.length) list = fresh;
      if (!list.length) list = pool.filter(notLast);
      if (!list.length) list = pool;
      const found = list[Math.floor(rng() * list.length)];
      if (last) {
        pairs++;
        if (found.value === last.value) equal++;
      }
      used.add(found.id);
      last = found;
      return found;
    },
  };
}

/** choice 'higher' | 'lower'. An equal value is correct for both choices. */
export function isCorrect(choice, left, right) {
  if (right.value === left.value) return true;
  return choice === 'higher' ? right.value > left.value : right.value < left.value;
}

export const isWon = (streak) => streak >= WIN_STREAK;
export const isPerfect = (streak, mode) => mode === 'daily' && streak >= DAILY_LENGTH;

/** `sport` is the English sport name. */
export function shareText({ sport, puzzleNo, streak }) {
  return `Daily Games · Higher or lower ${sport} #${puzzleNo} · streak ${streak} 🔥`;
}
