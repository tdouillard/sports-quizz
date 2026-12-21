/* Stats and saved progress in localStorage (no sign-in: everything stays on this device).
   Keys: dg.stats.<game>.<sport>, dg.progress.<game>.<sport>.<dateKey>. Only daily games count in stats. */

const PREFIX = 'dg.';

function read(key, fallback) {
  try { const raw = localStorage.getItem(PREFIX + key); return raw == null ? fallback : JSON.parse(raw); }
  catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
}

export const emptyStats = () => ({ played: 0, won: 0, streak: 0, maxStreak: 0, lastDate: null, dist: {}, best: null });

export function getStats(game, sport) {
  return { ...emptyStats(), ...read(`stats.${game}.${sport}`, {}) };
}

/** Previous period key: '2026-12-18' → '2026-12-17'; weekly '2026-W51' → '2026-W50' (W01 → last week of the previous year). */
function previousDay(key) {
  const w = /^(\d{4})-W(\d{2})$/.exec(key);
  if (w) {
    const year = Number(w[1]), week = Number(w[2]);
    if (week > 1) return `${year}-W${String(week - 1).padStart(2, '0')}`;
    // ISO week of Dec 28 is always the last week of its year
    const dec28 = new Date(Date.UTC(year - 1, 11, 28));
    const day = dec28.getUTCDay() || 7;
    dec28.setUTCDate(dec28.getUTCDate() + 4 - day);
    const last = Math.ceil(((dec28 - Date.UTC(dec28.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
    return `${year - 1}-W${String(last).padStart(2, '0')}`;
  }
  const d = new Date(`${key}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Records a finished daily puzzle once per date. result: { won: boolean, score?: number|string (key for the
 * distribution, e.g. number of guesses), higherIsBetter?: boolean, numeric?: number (for `best`) }.
 */
export function recordDaily(game, sport, dateKey, result) {
  const s = getStats(game, sport);
  if (s.lastDate === dateKey) return s;
  s.played += 1;
  if (result.won) {
    s.won += 1;
    s.streak = s.lastDate === previousDay(dateKey) ? s.streak + 1 : 1;
    s.maxStreak = Math.max(s.maxStreak, s.streak);
  } else {
    s.streak = 0;
  }
  if (result.score != null) s.dist[result.score] = (s.dist[result.score] ?? 0) + 1;
  if (typeof result.numeric === 'number') {
    const better = result.higherIsBetter === false ? (a, b) => a < b : (a, b) => a > b;
    if (s.best == null || better(result.numeric, s.best)) s.best = result.numeric;
  }
  s.lastDate = dateKey;
  s.lastWon = !!result.won;
  s.lastScore = result.score ?? null;
  write(`stats.${game}.${sport}`, s);
  return s;
}

export function loadProgress(game, sport, dateKey) {
  return read(`progress.${game}.${sport}.${dateKey}`, null);
}
export function saveProgress(game, sport, dateKey, state) {
  write(`progress.${game}.${sport}.${dateKey}`, state);
}

/** Global streak shown on the home page: days in a row with at least one daily game finished. */
export function markPlayedToday(dateKey) {
  const g = read('streak', { days: 0, last: null });
  if (g.last === dateKey) return g;
  g.days = g.last === previousDay(dateKey) ? g.days + 1 : 1;
  g.last = dateKey;
  write('streak', g);
  return g;
}
export function getGlobalStreak(dateKey) {
  const g = read('streak', { days: 0, last: null });
  return g.last === dateKey || g.last === previousDay(dateKey) ? g.days : 0;
}

export function getPref(name, fallback) { return read(`pref.${name}`, fallback); }
export function setPref(name, value) { write(`pref.${name}`, value); }
