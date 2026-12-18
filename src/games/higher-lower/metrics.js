/* "Higher or lower" metrics: one number per player, read from the data (docs/DATA.md). Pure, importable from Node.
   value(player, ctx) → number, or null when the data lacks it (the player is then not used for that metric).
   ctx = { refYear, editions[] } where refYear is the puzzle year (ages and careers still running use it). */

// a metric needs this many players with a value to be used. Low on purpose: the chain reuses players once the pool
// runs low, so a small data set still plays (real data has hundreds of players per sport).
export const MIN_POOL = 10;

export const TROPHY_KINDS = ['league-title', 'ucl', 'cup', 'world-cup', 'euro', 'copa-america', 'afcon'];
export const MEDAL_KINDS = ['gold', 'silver', 'bronze'];

/** Count of honours of the given kinds, or null when the player has no honours list. */
export function honourCount(player, kinds) {
  if (!Array.isArray(player.honours)) return null;
  return player.honours.filter((h) => kinds.includes(h.kind)).length;
}

export function statOf(player, key) {
  const v = player.stats?.[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Year from "1984-12-30" or "1984"; null when unknown. */
export function birthYear(player) {
  const y = Number.parseInt(String(player.born ?? '').slice(0, 4), 10);
  return Number.isFinite(y) ? y : null;
}

const ageOf = (p, ctx) => {
  const y = birthYear(p);
  return y == null ? null : ctx.refYear - y;
};

/** Years between the first season and the last (open careers run to refYear). */
function yearsActive(p, ctx) {
  if (!Array.isArray(p.stints) || !p.stints.length) return null;
  const from = Math.min(...p.stints.map((s) => s.from));
  const to = Math.max(...p.stints.map((s) => s.to ?? ctx.refYear));
  return Number.isFinite(from) && Number.isFinite(to) ? to - from : null;
}

/** Olympic Games the player was part of: an edition counts when a national-team span covers its year and season matches. */
function editionsAttended(p, ctx) {
  if (!ctx.editions?.length || !Array.isArray(p.stints) || !p.stints.length) return null;
  const season = p.extra?.season ?? 'both';
  let n = 0;
  for (const e of ctx.editions) {
    if (season !== 'both' && season !== e.season) continue;
    if (p.stints.some((s) => s.from <= e.year && e.year <= (s.to ?? ctx.refYear))) n++;
  }
  return n;
}

/** Distinct clubs in the career, or null without a career. */
function clubCount(p) {
  if (!Array.isArray(p.stints)) return null;
  return new Set(p.stints.map((s) => s.teamId)).size;
}

const medalCount = (p) => honourCount(p, MEDAL_KINDS) ?? statOf(p, 'medals');

export const METRICS = [
  /* NBA */
  { id: 'nba-titles', sport: 'nba', title: 'higher-lower.m.nba-titles', unit: 'higher-lower.u.titles', value: (p) => honourCount(p, ['champion']) },
  { id: 'nba-mvp', sport: 'nba', title: 'higher-lower.m.nba-mvp', unit: 'higher-lower.u.awards', value: (p) => honourCount(p, ['mvp']) },
  { id: 'nba-allstar', sport: 'nba', title: 'higher-lower.m.nba-allstar', unit: 'higher-lower.u.selections', value: (p) => honourCount(p, ['all-star']) },
  { id: 'nba-points', sport: 'nba', title: 'higher-lower.m.nba-points', unit: 'higher-lower.u.points', value: (p) => statOf(p, 'pts') },
  { id: 'nba-height', sport: 'nba', title: 'higher-lower.m.nba-height', unit: 'higher-lower.u.cm', value: (p) => (typeof p.heightCm === 'number' ? p.heightCm : null) },

  /* football */
  { id: 'fb-ballon', sport: 'football', title: 'higher-lower.m.fb-ballon', unit: 'higher-lower.u.awards', value: (p) => honourCount(p, ['ballon-dor']) },
  { id: 'fb-clubs', sport: 'football', title: 'higher-lower.m.fb-clubs', unit: 'higher-lower.u.clubs', value: clubCount },
  { id: 'fb-trophies', sport: 'football', title: 'higher-lower.m.fb-trophies', unit: 'higher-lower.u.titles', value: (p) => honourCount(p, TROPHY_KINDS) },
  { id: 'fb-goals', sport: 'football', title: 'higher-lower.m.fb-goals', unit: 'higher-lower.u.goals', value: (p) => statOf(p, 'goals') },
  { id: 'fb-apps', sport: 'football', title: 'higher-lower.m.fb-apps', unit: 'higher-lower.u.matches', value: (p) => statOf(p, 'apps') },
  { id: 'fb-caps', sport: 'football', title: 'higher-lower.m.fb-caps', unit: 'higher-lower.u.caps', value: (p) => statOf(p, 'caps') },
  { id: 'fb-age', sport: 'football', title: 'higher-lower.m.age', unit: 'higher-lower.u.years', value: ageOf },

  /* LoL */
  { id: 'lol-worlds', sport: 'lol', title: 'higher-lower.m.lol-worlds', unit: 'higher-lower.u.titles', value: (p) => honourCount(p, ['worlds']) },
  { id: 'lol-worlds-app', sport: 'lol', title: 'higher-lower.m.lol-worlds-app', unit: 'higher-lower.u.events', value: (p) => statOf(p, 'worldsAppearances') },
  { id: 'lol-regional', sport: 'lol', title: 'higher-lower.m.lol-regional', unit: 'higher-lower.u.titles', value: (p) => honourCount(p, ['regional-title']) },
  { id: 'lol-years', sport: 'lol', title: 'higher-lower.m.lol-years', unit: 'higher-lower.u.years', value: yearsActive },

  /* Olympics */
  { id: 'oly-medals', sport: 'olympics', title: 'higher-lower.m.oly-medals', unit: 'higher-lower.u.medals', value: medalCount },
  { id: 'oly-golds', sport: 'olympics', title: 'higher-lower.m.oly-golds', unit: 'higher-lower.u.golds', value: (p) => honourCount(p, ['gold']) },
  { id: 'oly-editions', sport: 'olympics', title: 'higher-lower.m.oly-editions', unit: 'higher-lower.u.games', value: editionsAttended },
  { id: 'oly-age', sport: 'olympics', title: 'higher-lower.m.age', unit: 'higher-lower.u.years', value: ageOf },
];

export const metricsFor = (sport) => METRICS.filter((m) => m.sport === sport);

/** The metric's value for a player, or null when missing or not a finite number. */
export function metricValue(metric, player, ctx) {
  const v = metric.value(player, ctx);
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}
