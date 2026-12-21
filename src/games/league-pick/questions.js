/* "Which one?" question builders. Pure: no DOM, no fetch, randomness only from the rng passed in
   (daily puzzles are the same for everyone). Importable from Node tests.

   A question: { type, prompt (i18n key), vars?, subject, options, answer }
   - subject: what is shown (team / player / edition), with no hint about the answer
   - options: 2–4 distinct answer cards, exactly one with value === answer
   - option: { value, text?, i18n? (key prefix, value appended), flag? (ISO code), mono? ({short, colours}), short?, accent? } */

import { pick, shuffle } from '../../engine/seed.js';

export const ROUNDS = 10;
export const NOW_YEAR = 2026; // careers still running count up to this season end year
export const MIN_SUBJECTS = 6; // below this many famous subjects we widen the fame threshold

export const FOOTBALL_LEAGUES = {
  // one fixed, clearly different colour per league (readable on light and dark), so a card always keeps its colour
  eng: { name: 'Premier League', short: 'PL', accent: '#7c3aed' },
  esp: { name: 'LaLiga', short: 'LL', accent: '#e11d48' },
  ita: { name: 'Serie A', short: 'SA', accent: '#2563eb' },
  ger: { name: 'Bundesliga', short: 'BL', accent: '#f59e0b' },
  fra: { name: 'Ligue 1', short: 'L1', accent: '#14b8a6' },
};
const LOL_ACCENT = { lck: '#c89b3c', lpl: '#e11d48', lec: '#0e9fd6', lcs: '#1f9d55' };
const NBA_POSITIONS = ['G', 'F', 'C'];
const LOL_ROLES = ['top', 'jungle', 'mid', 'bot', 'support'];
const LOL_ROLE_SHORT = { top: 'TOP', jungle: 'JG', mid: 'MID', bot: 'BOT', support: 'SUP' };
const NBA_CONF_SHORT = { east: 'E', west: 'W' };

export const TYPES = {
  football: ['club-league', 'player-league', 'player-nat', 'club-country'],
  nba: ['team-conf', 'team-div', 'player-team', 'player-pos'],
  lol: ['team-region', 'player-role', 'player-nat'],
  olympics: ['athlete-country', 'athlete-sport', 'edition-city', 'city-year'],
};

/* ---------- small helpers ---------- */

/** Seasons a stint covers (inclusive; open stints count up to `now`). */
export function seasons(stint, now = NOW_YEAR) {
  return Math.max(1, (stint.to ?? now) - stint.from + 1);
}

/** Key with the most seasons, or null when there is a tie or no stint has a key. */
export function topKey(player, now, keyOf) {
  const counts = new Map();
  for (const s of player.stints ?? []) {
    const k = keyOf(s);
    if (k == null) continue;
    counts.set(k, (counts.get(k) ?? 0) + seasons(s, now));
  }
  let best = null, bestN = 0, tie = false;
  for (const [k, n] of counts) {
    if (n > bestN) { best = k; bestN = n; tie = false; }
    else if (n === bestN) tie = true;
  }
  return tie ? null : best;
}

const single = (p) => (p.positions?.length === 1 ? p.positions[0] : null);

/* Subjects carry only what is shown on screen. Anything that would give the answer away (a team's country, a
   player's nationality or stints, an edition's host country) stays out. */
const teamSubject = (tm) => ({ kind: 'team', id: tm.id, name: tm.name, short: tm.short ?? tm.name.slice(0, 3).toUpperCase(), colours: tm.colours });
const playerSubject = (p) => ({ kind: 'player', id: p.id, name: p.name });
const editionSubject = (e) => ({ kind: 'edition', id: e.id, year: e.year, season: e.season });

const labelKey = (o) => (o.flag ? `flag:${o.flag}` : o.i18n ? `${o.i18n}${o.value}` : `text:${o.text ?? o.value}`);

/**
 * Correct option + n distractors from `all`, each distinct by value and by label. Returns null when there are
 * not enough distractors. `exclude(option)` drops candidates (e.g. the player's other nationalities).
 */
export function makeOptions(rng, correct, all, n, exclude) {
  const seenValue = new Set([correct.value]);
  const seenLabel = new Set([labelKey(correct)]);
  const pool = [];
  for (const o of all) {
    if (seenValue.has(o.value) || seenLabel.has(labelKey(o)) || exclude?.(o)) continue;
    seenValue.add(o.value);
    seenLabel.add(labelKey(o));
    pool.push(o);
  }
  if (pool.length < n) return null;
  return shuffle(rng, [correct, ...shuffle(rng, pool).slice(0, n)]);
}

/* ---------- option builders ---------- */

const leagueOpt = (code) => ({ value: code, text: FOOTBALL_LEAGUES[code].name, short: FOOTBALL_LEAGUES[code].short, accent: FOOTBALL_LEAGUES[code].accent });
const countryOpt = (code) => ({ value: code, flag: code });
const teamOpt = (tm) => ({ value: tm.id, text: tm.name, mono: { short: tm.short ?? tm.name.slice(0, 3).toUpperCase(), colours: tm.colours } });
const regionOpt = (code) => ({ value: code, text: code.toUpperCase(), short: code.toUpperCase().slice(0, 4), accent: LOL_ACCENT[code] });
const sportOpt = (slug) => ({ value: slug, i18n: 'league-pick.sport.', text: slug[0].toUpperCase() + slug.slice(1), short: slug.slice(0, 2).toUpperCase() });

/* ---------- question context ---------- */

function makeContext(data, rng, { mode, now }) {
  const teams = data.teams ?? [];
  const players = data.players ?? [];
  const editions = data.editions ?? (data.extra?.editions ? [...data.extra.editions.values()] : []);
  const byId = new Map(teams.map((tm) => [tm.id, tm]));
  const distinct = (xs) => [...new Set(xs.filter(Boolean))];
  const cityCount = new Map();
  for (const e of editions) cityCount.set(e.city, (cityCount.get(e.city) ?? 0) + 1);
  return {
    rng, mode, now, teams, players, editions, byId, used: new Set(),
    cityCount,
    playerCountries: distinct(players.map((p) => p.nationality?.[0])).map(countryOpt),
    teamCountries: distinct(teams.map((tm) => tm.country)).map(countryOpt),
    divisions: distinct(teams.map((tm) => tm.division)).map((d) => ({ value: d, i18n: 'league-pick.div.', text: d, short: d.slice(0, 2).toUpperCase() })),
    regions: distinct(teams.map((tm) => tm.league).filter((l) => l && l !== 'other')).map(regionOpt),
    sports: distinct(players.map(single)).map(sportOpt),
    cities: distinct(editions.map((e) => e.city)).map((c) => ({ value: c, text: c })),
  };
}

/** Prefers famous players (fame ≥ 70, then ≥ 50 daily; practice goes lower). Falls back to every match. */
function famePool(c, list, pred) {
  const base = list.filter(pred);
  for (const min of c.mode === 'practice' ? [50, 0] : [70, 50]) {
    const famous = base.filter((p) => (p.fame ?? 0) >= min);
    if (famous.length >= MIN_SUBJECTS) return famous;
  }
  return base;
}

/** Random subject, preferring ones not used yet in this run. */
function choose(c, list) {
  if (!list.length) return null;
  const fresh = list.filter((x) => !c.used.has(x.id));
  return pick(c.rng, fresh.length ? fresh : list);
}

const make = (type, subject, options, answer, vars) =>
  (options ? { type, prompt: `league-pick.q.${type}`, vars, subject, options, answer } : null);

const leagueOf = (c, s) => c.byId.get(s.teamId)?.league;
const keyFootballLeague = (c) => (s) => (FOOTBALL_LEAGUES[leagueOf(c, s)] ? leagueOf(c, s) : null);
const keyTeam = (c) => (s) => (c.byId.has(s.teamId) ? s.teamId : null);

/** Nationality question (football, LoL, Olympics): flags only, the player's other nationalities are not distractors. */
function nationalityQuestion(c, type) {
  const p = choose(c, famePool(c, c.players, (x) => x.nationality?.length > 0));
  if (!p) return null;
  const correct = countryOpt(p.nationality[0]);
  return make(type, playerSubject(p), makeOptions(c.rng, correct, c.playerCountries, 3, (o) => p.nationality.includes(o.value)), correct.value);
}

const GENERATORS = {
  /* football */
  'club-league': (c) => {
    const tm = choose(c, c.teams.filter((x) => FOOTBALL_LEAGUES[x.league]));
    if (!tm) return null;
    const correct = leagueOpt(tm.league);
    const all = Object.keys(FOOTBALL_LEAGUES).map(leagueOpt);
    return make('club-league', teamSubject(tm), makeOptions(c.rng, correct, all, 3), correct.value);
  },
  'player-league': (c) => {
    const pred = (x) => topKey(x, c.now, keyFootballLeague(c)) != null;
    const p = choose(c, famePool(c, c.players, pred));
    if (!p) return null;
    const correct = leagueOpt(topKey(p, c.now, keyFootballLeague(c)));
    const all = Object.keys(FOOTBALL_LEAGUES).map(leagueOpt);
    return make('player-league', playerSubject(p), makeOptions(c.rng, correct, all, 3), correct.value);
  },
  'player-nat': (c) => nationalityQuestion(c, 'player-nat'),
  'club-country': (c) => {
    const tm = choose(c, c.teams.filter((x) => x.country));
    if (!tm) return null;
    const correct = countryOpt(tm.country);
    return make('club-country', teamSubject(tm), makeOptions(c.rng, correct, c.teamCountries, 3), correct.value);
  },

  /* NBA */
  'team-conf': (c) => {
    const tm = choose(c, c.teams.filter((x) => x.group === 'east' || x.group === 'west'));
    if (!tm) return null;
    const correct = { value: tm.group, i18n: 'league-pick.conf.', text: tm.group, short: NBA_CONF_SHORT[tm.group] };
    const all = ['east', 'west'].map((g) => ({ value: g, i18n: 'league-pick.conf.', text: g, short: NBA_CONF_SHORT[g] }));
    return make('team-conf', teamSubject(tm), makeOptions(c.rng, correct, all, 1), correct.value);
  },
  'team-div': (c) => {
    const tm = choose(c, c.teams.filter((x) => x.division));
    if (!tm) return null;
    const correct = c.divisions.find((d) => d.value === tm.division);
    return make('team-div', teamSubject(tm), makeOptions(c.rng, correct, c.divisions, 3), correct.value);
  },
  'player-team': (c) => {
    const pred = (x) => topKey(x, c.now, keyTeam(c)) != null;
    const p = choose(c, famePool(c, c.players, pred));
    if (!p) return null;
    const correct = teamOpt(c.byId.get(topKey(p, c.now, keyTeam(c))));
    const all = c.teams.map(teamOpt);
    return make('player-team', playerSubject(p), makeOptions(c.rng, correct, all, 3), correct.value);
  },
  'player-pos': (c) => {
    const p = choose(c, famePool(c, c.players, (x) => NBA_POSITIONS.includes(single(x))));
    if (!p) return null;
    const pos = single(p);
    const all = NBA_POSITIONS.map((g) => ({ value: g, i18n: 'league-pick.pos.', text: g, short: g }));
    return make('player-pos', playerSubject(p), makeOptions(c.rng, { value: pos, i18n: 'league-pick.pos.', text: pos, short: pos }, all, 2), pos);
  },

  /* LoL */
  'team-region': (c) => {
    const tm = choose(c, c.teams.filter((x) => x.league && x.league !== 'other'));
    if (!tm) return null;
    const correct = regionOpt(tm.league);
    return make('team-region', teamSubject(tm), makeOptions(c.rng, correct, c.regions, 3), correct.value);
  },
  'player-role': (c) => {
    const p = choose(c, famePool(c, c.players, (x) => LOL_ROLES.includes(single(x))));
    if (!p) return null;
    const role = single(p);
    const opt = (r) => ({ value: r, i18n: 'league-pick.role.', text: r, short: LOL_ROLE_SHORT[r] });
    return make('player-role', playerSubject(p), makeOptions(c.rng, opt(role), LOL_ROLES.map(opt), 3), role);
  },
  /* Olympics */
  'athlete-country': (c) => nationalityQuestion(c, 'athlete-country'),
  'athlete-sport': (c) => {
    const p = choose(c, famePool(c, c.players, (x) => single(x) != null));
    if (!p) return null;
    const correct = sportOpt(single(p));
    return make('athlete-sport', playerSubject(p), makeOptions(c.rng, correct, c.sports, 3), correct.value);
  },
  'edition-city': (c) => {
    const e = choose(c, c.editions);
    if (!e) return null;
    const correct = { value: e.city, text: e.city };
    return make('edition-city', editionSubject(e), makeOptions(c.rng, correct, c.cities, 3, (o) => o.text === e.city), correct.value);
  },
  'city-year': (c) => {
    const e = choose(c, c.editions.filter((x) => c.cityCount.get(x.city) === 1));
    if (!e) return null;
    const correct = { value: e.id, text: String(e.year) };
    const all = c.editions.map((x) => ({ value: x.id, text: String(x.year) }));
    // here the city is the prompt (shown), the year is the answer
    return make('city-year', { ...editionSubject(e), city: e.city }, makeOptions(c.rng, correct, all, 3, (o) => o.text === correct.text), correct.value, { city: e.city });
  },
};

/**
 * `count` rounds for a sport (default 10), from `data` = { teams, players, editions? | extra.editions }
 * and the rng. Returns fewer rounds only when the data cannot support more (never throws on sparse data).
 */
export function buildRounds(data, rng, { sport, mode = 'daily', count = ROUNDS, now = NOW_YEAR } = {}) {
  const types = TYPES[sport] ?? [];
  if (!types.length) return [];
  const c = makeContext(data, rng, { mode, now });
  const rounds = [];
  for (let attempt = 0; rounds.length < count && attempt < count * 30; attempt++) {
    const type = pick(rng, types);
    const q = GENERATORS[type](c);
    if (!q) continue;
    c.used.add(q.subject.id);
    rounds.push(q);
  }
  return rounds;
}
