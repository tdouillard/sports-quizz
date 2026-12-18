/* Deterministic randomness. Daily puzzles: same seed for everyone on the same UTC day. Practice: random seed,
   reproducible with ?seed=… in the URL. Pure module (no DOM), importable from Node tests. */

export function hashString(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0) * 4096 + (h1 >>> 20);
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 'YYYY-MM-DD' of the given date in UTC. */
export function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/** Puzzle number: days since launch (2026-12-18 UTC) + 1. Shown in share texts ("#12"). */
export const EPOCH = Date.UTC(2026, 11, 18);
export function dayNumber(date = new Date()) {
  const d = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.floor((d - EPOCH) / 86400000) + 1;
}

/** ISO week key 'YYYY-Www' (for weekly games like the logic grid). */
export function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Milliseconds until the next UTC midnight (next daily puzzle). */
export function msToNextDay(date = new Date()) {
  const next = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
  return next - date.getTime();
}

/**
 * The RNG for a game. mode 'daily' → seeded by date+game+sport; 'practice' → by the given seed (or a random one).
 * Returns { rng, seed } so practice pages can show / link the seed.
 */
export function rngFor({ game, sport, mode = 'daily', seed, date = new Date() }) {
  const key = mode === 'daily' ? `${todayKey(date)}:${game}:${sport}` : String(seed ?? Math.floor(Math.random() * 1e9));
  return { rng: mulberry32(hashString(key)), seed: key };
}

export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

export function shuffle(rng, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Picks one item; weight(item) >= 0. */
export function weightedPick(rng, arr, weight) {
  const total = arr.reduce((s, x) => s + weight(x), 0);
  let r = rng() * total;
  for (const x of arr) { r -= weight(x); if (r <= 0) return x; }
  return arr[arr.length - 1];
}
