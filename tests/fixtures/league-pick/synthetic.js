/* Deterministic SYNTHETIC data for unit tests (placeholder names, invented careers and stats). Same shape as
   docs/DATA.md so the pure logic of both games can run on every sport without the real data files.
   Not real people or clubs: never shown in the app. */

import { mulberry32 } from '../../../src/engine/seed.js';

const pick = (r, a) => a[Math.floor(r() * a.length)];
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

const FOOTBALL_LEAGUE_COUNTRY = { eng: 'gb-eng', esp: 'es', ita: 'it', ger: 'de', fra: 'fr', other: 'nl' };
const NBA_DIVISIONS = ['atlantic', 'central', 'southeast', 'northwest', 'pacific', 'southwest'];
const LOL_LEAGUES = ['lck', 'lpl', 'lec', 'lcs'];
const LOL_COUNTRY = { lck: 'kr', lpl: 'cn', lec: 'de', lcs: 'us' };
const OLY_COUNTRIES = ['us', 'fr', 'de', 'gb', 'cn', 'jp', 'it', 'br'];
const OLY_SPORTS = ['athletics', 'swimming', 'rowing', 'judo', 'boxing', 'cycling'];

export const OLY_EDITIONS = [
  [1900, 'summer', 'Paris', 'fr'], [1904, 'summer', 'St. Louis', 'us'], [1908, 'summer', 'London', 'gb'],
  [1924, 'winter', 'Chamonix', 'fr'], [1924, 'summer', 'Paris', 'fr'], [1936, 'summer', 'Berlin', 'de'],
  [1948, 'summer', 'London', 'gb'], [1960, 'summer', 'Rome', 'it'], [1964, 'summer', 'Tokyo', 'jp'],
  [1968, 'summer', 'Mexico City', 'mx'], [1972, 'summer', 'Munich', 'de'], [1976, 'summer', 'Montreal', 'ca'],
  [1984, 'summer', 'Los Angeles', 'us'], [1988, 'winter', 'Calgary', 'ca'], [1992, 'summer', 'Barcelona', 'es'],
  [1996, 'summer', 'Atlanta', 'us'], [2000, 'summer', 'Sydney', 'au'], [2004, 'summer', 'Athens', 'gr'],
  [2008, 'summer', 'Beijing', 'cn'], [2012, 'summer', 'London', 'gb'], [2016, 'summer', 'Rio de Janeiro', 'br'],
  [2020, 'summer', 'Tokyo', 'jp'], [2024, 'summer', 'Paris', 'fr'],
].map(([year, season, city, country]) => ({ id: `${year}-${season}`, year, season, city, country, lat: 0, lng: 0 }));

function makeTeams(sport) {
  const teams = [];
  if (sport === 'football') {
    const leagues = ['eng', 'esp', 'ita', 'ger', 'fra', 'other'];
    for (let i = 0; i < 18; i++) {
      const league = leagues[i % leagues.length];
      teams.push({ id: `fb-club-${i}`, name: `Club ${i}`, short: `C${i}`, colours: ['#333333', '#eeeeee'], country: FOOTBALL_LEAGUE_COUNTRY[league], league, group: FOOTBALL_LEAGUE_COUNTRY[league], active: true });
    }
  } else if (sport === 'nba') {
    for (let i = 0; i < 12; i++) {
      teams.push({ id: `nba-team-${i}`, name: `Team ${i}`, short: `T${i}`, colours: ['#112233', '#ffffff'], country: 'us', league: 'nba', group: i % 2 ? 'west' : 'east', division: NBA_DIVISIONS[i % 6], active: true });
    }
  } else if (sport === 'lol') {
    for (let i = 0; i < 10; i++) {
      const league = LOL_LEAGUES[i % 4];
      teams.push({ id: `lol-org-${i}`, name: `Org ${i}`, short: `O${i}`, colours: ['#000000', '#ffffff'], country: LOL_COUNTRY[league], league, group: league, active: true });
    }
  } else {
    for (const cc of OLY_COUNTRIES) teams.push({ id: `oly-${cc}`, name: `Nation ${cc}`, short: cc.toUpperCase(), colours: ['#ffffff', '#000000'], country: cc, league: 'oly', group: 'eu', active: true });
  }
  return teams;
}

function makePlayer(sport, r, i, teams) {
  const fame = int(r, 30, 100);
  const base = { id: `${sport}-p${i}`, name: `Player ${String(i).padStart(3, '0')}`, aliases: [], fame, nationality: [pick(r, ['us', 'fr', 'de', 'es', 'it', 'gb', 'br', 'jp'])], born: `${int(r, 1960, 2005)}-06-01`, stats: {}, extra: {} };
  const start = int(r, 1985, 2016);
  const stints = [];
  if (sport === 'olympics') {
    const cc = pick(r, OLY_COUNTRIES);
    stints.push({ teamId: `oly-${cc}`, from: start, to: start + int(r, 4, 16) });
    base.nationality = [cc];
    base.positions = [pick(r, OLY_SPORTS)];
    base.extra = { season: pick(r, ['summer', 'winter', 'both']) };
    base.honours = [];
    for (const e of OLY_EDITIONS.slice(0, int(r, 0, 5))) {
      if (r() < 0.5) base.honours.push({ kind: pick(r, ['gold', 'silver', 'bronze']), year: e.year, edition: e.id, event: 'Event' });
    }
    base.stats = { medals: base.honours.length };
    return { ...base, stints };
  }
  const pool = teams;
  let year = start;
  for (let k = 0; k < int(r, 1, 3); k++) {
    const team = pick(r, pool);
    const to = r() < 0.2 ? null : year + int(r, 1, 6);
    stints.push({ teamId: team.id, from: year, to });
    year = (to ?? year + 2) + 1;
  }
  base.stints = stints;
  base.honours = [];
  const addH = (kind, teamId) => base.honours.push(teamId ? { kind, year: start + 1, teamId } : { kind, year: start + 1 });
  const teamOf = () => pick(r, stints).teamId;
  if (sport === 'nba') {
    base.positions = [pick(r, ['G', 'F', 'C'])];
    base.heightCm = int(r, 180, 218);
    for (let k = int(r, 0, 3); k > 0; k--) addH('champion', teamOf());
    for (let k = int(r, 0, 2); k > 0; k--) addH('mvp');
    for (let k = int(r, 0, 9); k > 0; k--) addH('all-star');
    base.stats = { pts: int(r, 1000, 40000), games: int(r, 100, 1500) };
    if (r() < 0.3) delete base.stats.pts; // some players have no points: the metric must cope
  } else if (sport === 'football') {
    base.positions = [pick(r, ['GK', 'DF', 'MF', 'FW'])];
    for (let k = int(r, 0, 1); k > 0; k--) addH('ballon-dor');
    for (let k = int(r, 0, 3); k > 0; k--) addH('league-title', teamOf());
    for (let k = int(r, 0, 1); k > 0; k--) addH('ucl', teamOf());
    base.stats = { apps: int(r, 0, 600), goals: int(r, 0, 300), caps: int(r, 0, 150) };
  } else {
    base.positions = [pick(r, ['top', 'jungle', 'mid', 'bot', 'support'])];
    const lol = pick(r, LOL_LEAGUES);
    const lolTeam = teams.find((tm) => tm.league === lol) ?? teams[0];
    stints.length = 0;
    stints.push({ teamId: lolTeam.id, from: start, to: start + int(r, 1, 8) });
    for (let k = int(r, 0, 2); k > 0; k--) addH('worlds', lolTeam.id);
    for (let k = int(r, 0, 2); k > 0; k--) addH('regional-title', lolTeam.id);
    base.stats = { worldsAppearances: int(r, 0, 9), games: int(r, 10, 900) };
    base.extra = { signature: [] };
  }
  return { ...base, stints };
}

/** { teams, players, editions } for a sport: `count` players, placeholder names, reproducible from `seed`. */
export function synthetic(sport, { seed = 7, count = 60 } = {}) {
  const r = mulberry32(seed);
  const teams = makeTeams(sport);
  const players = [];
  for (let i = 0; i < count; i++) players.push(makePlayer(sport, r, i, teams));
  return { teams, players, editions: sport === 'olympics' ? OLY_EDITIONS : [] };
}
