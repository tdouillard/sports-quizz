/* Build-time generator for the logic grid (Node 20+, no dependency).
   node scripts/puzzles/logic-grid.js                      → puzzles/logic-grid/<sport>.json from data/<sport>/
   node scripts/puzzles/logic-grid.js --data tests/fixtures → puzzles/logic-grid/fixtures/<sport>.json
   Options: --sport nba,football  --count 64  (deterministic: the same inputs always give the same files) */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GAME = pathToFileURL(join(ROOT, 'src/games/logic-grid/')).href;
const { generatePuzzle, failureReason, MAX_OPEN } = await import(GAME + 'generate.js');
const { entityFromTeam, entityFromEdition, assignNicks, displayName } = await import(GAME + 'clues.js');

/* Player-career sets ("All of X's teams are in row B") only use well-known players. Same rule for every sport. A player
   is used when at least 2 of his teams are in the grid (the set then covers those teams; its line clues need all). */
const PLAYER_FAME = 85;
/* NBA titles: the 1948 Baltimore Bullets (folded in 1954) are not the Washington Wizards' championship. */
const FOLDED_CHAMPIONS = new Set(['Baltimore Bullets']);
/* Mixed pools (20 tiles): the top 5 football leagues with 4 clubs each, the 4 LoL regions with 5 teams each. Each puzzle
   draws from the `candidates` best-known per league. Football country = the league's country (England, not "UK"). */
const MIXED = {
  football: { leagues: ['eng', 'esp', 'ita', 'ger', 'fra'], perLeague: 4, candidates: 8 },
  lol: { leagues: ['lck', 'lpl', 'lcs', 'lec'], perLeague: 5, candidates: 7 },
};
const FOOTBALL_COUNTRY = { eng: 'gb-eng', esp: 'es', ita: 'it', ger: 'de', fra: 'fr' };
const { mulberry32, hashString, shuffle } = await import(pathToFileURL(join(ROOT, 'src/engine/seed.js')).href);

const args = Object.fromEntries(process.argv.slice(2).flatMap((a, i, all) => {
  if (!a.startsWith('--')) return [];
  const [k, v] = a.slice(2).split('=');
  return [[k, v ?? all[i + 1]]];
}));
const dataDir = resolve(ROOT, args.data || 'data');
const fixtures = /fixtures/.test(dataDir);
const COUNT = Number(args.count || 64);
const SPORTS = (args.sport || 'nba,football,olympics,lol').split(',');

/* Grid shapes by number of tiles (rows × cols). 5 × 4 is the default: four columns stay legible at 360 px. The NBA uses
   6 × 5 so that every one of its 30 teams is in the grid. */
const GRIDS = [[30, [6, 5]], [20, [5, 4]], [16, [4, 4]], [12, [4, 3]], [9, [3, 3]], [6, [2, 3]]];
const gridFor = (n) => GRIDS.find(([size]) => size <= n);

const readJSON = async (rel) => {
  const p = join(dataDir, rel);
  if (!existsSync(p)) return null;
  return JSON.parse(await readFile(p, 'utf8'));
};

/* NBA championships per team (data/nba/lists.json, 'nba-champions'): a champion counts for the team whose name or alias it
   is. Returns Map team id → titles, or null when the list is missing. */
async function nbaTitles(teams) {
  const entry = ((await readJSON('nba/lists.json')) || []).find((l) => l.id === 'nba-champions');
  if (!entry) return null;
  const champions = entry.rows.map((r) => r.cells[entry.answerCol ?? 1]).filter((c) => !FOLDED_CHAMPIONS.has(c));
  return new Map(teams.map((t) => [t.id, champions.filter((c) => c === t.name || (t.aliases || []).includes(c)).length]));
}

/* Pools: each pool is one set of entities a puzzle is drawn from (a league, a season, all NBA teams…). */
async function poolsFor(sport) {
  if (sport === 'olympics') {
    const editions = await readJSON('olympics/editions.json');
    if (!editions) return null;
    const ents = editions.map(entityFromEdition);
    return { target: 20, pools: ['summer', 'winter'].map((s) => ({ label: s, ents: ents.filter((e) => e.league === s) })), players: [] };
  }
  const teams = ((await readJSON(`${sport}/teams.json`)) || []).filter((t) => t.active !== false);
  if (!teams.length) return null;
  const allPlayers = (await readJSON(`${sport}/players.json`)) || [];
  const players = allPlayers.filter((p) => (p.fame ?? 0) >= PLAYER_FAME);
  const byLeague = (leagues) => teams.filter((t) => leagues.includes(t.league));
  let pools = [];
  if (sport === 'nba') pools = [{ label: 'nba', ents: teams }];
  if (sport === 'football' || sport === 'lol') {
    // a mixed pool: the same number of clubs / teams from each league, so league and country sets exist (each set
    // is then exactly a line long). "Famous" = how many well-known players (fame ≥ 60) had a stint there: clubs and
    // teams carry no fame field.
    const famous = new Map();
    for (const p of allPlayers) {
      if ((p.fame ?? 0) < 60) continue;
      for (const id of new Set((p.stints || []).map((s) => s.teamId))) famous.set(id, (famous.get(id) ?? 0) + 1);
    }
    const { leagues, perLeague, candidates } = MIXED[sport];
    const ents = leagues.flatMap((l) => byLeague([l])
      .sort((a, b) => (famous.get(b.id) ?? 0) - (famous.get(a.id) ?? 0) || (a.id < b.id ? -1 : 1))
      .slice(0, candidates)
      .map((t) => ({
        ...entityFromTeam(t),
        nick: sport === 'football' ? displayName(t.name) : entityFromTeam(t).nick,
        country: sport === 'football' ? FOOTBALL_COUNTRY[l] : t.country,
      })));
    return { target: 20, pools: [{ label: sport, ents, perLeague }], players };
  }
  if (!pools.length) pools = [{ label: 'all', ents: teams }];
  const titles = sport === 'nba' ? await nbaTitles(teams) : null;
  // NBA nicks take an article in the texts ("the Celtics"); the other sports' nicks stand alone
  const toEntity = (t) => entityFromTeam(t, { titles: titles?.get(t.id), article: sport === 'nba' });
  // NBA: the whole league (30 teams, 6 × 5); other sports: 20 tiles
  return { target: sport === 'nba' ? 30 : 20, pools: pools.map((p) => ({ ...p, ents: p.ents.map(toEntity) })), players };
}

async function buildSport(sport) {
  const info = await poolsFor(sport);
  if (!info) { console.log(`${sport}: no data in ${dataDir}, skipped`); return; }
  const usable = info.pools.filter((p) => p.ents.length >= 6);
  if (!usable.length) { console.log(`${sport}: pools too small, skipped`); return; }
  const puzzles = [];
  const t0 = Date.now();
  let failures = 0;
  const kinds = {};
  let clueSum = 0, teamSum = 0, theme = 0, initial = 0, startSum = 0, maxOpen = 0;
  for (let i = 0; i < COUNT; i++) {
    const pool = usable[i % usable.length];
    const size = Math.min(info.target, pool.ents.length);
    const [N, [rows, cols]] = gridFor(size);
    let res = null;
    for (let retry = 0; retry < 6 && !res; retry++) {
      const rng = mulberry32(hashString(`logic-grid:${sport}:${i}:${retry}`));
      // a mixed pool draws the same number of clubs from each league; otherwise a plain random sample
      const drawn = pool.perLeague
        ? [...new Set(pool.ents.map((e) => e.league))].flatMap((l) => shuffle(rng, pool.ents.filter((e) => e.league === l)).slice(0, pool.perLeague))
        : shuffle(rng, pool.ents).slice(0, N);
      const ents = assignNicks(drawn.map((e) => ({ ...e })));
      const ids = new Set(ents.map((e) => e.id));
      const players = info.players.filter((p) => new Set((p.stints || []).map((s) => s.teamId).filter((id) => ids.has(id))).size >= 2);
      const id = `${sport}-${String(i + 1).padStart(3, '0')}`;
      res = generatePuzzle({ id, pool: ents, players, rows, cols, rng });
      if (!res) failures++;
    }
    if (!res) throw new Error(`${sport} #${i + 1}: no unique grid after retries (${failureReason()})`);
    puzzles.push(res.puzzle);
    clueSum += res.stats.clues;
    teamSum += res.stats.teams;
    theme += res.stats.theme;
    initial += res.stats.initial;
    startSum += res.stats.startHints;
    maxOpen = Math.max(maxOpen, res.stats.maxOpen);
    for (const [k, n] of Object.entries(res.stats.kinds)) kinds[k] = (kinds[k] ?? 0) + n;
  }
  const outDir = join(ROOT, 'puzzles/logic-grid', fixtures ? 'fixtures' : '');
  await mkdir(outDir, { recursive: true });
  const outFile = join(outDir, `${sport}.json`);
  await writeFile(outFile, JSON.stringify(puzzles));
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`${sport}: ${puzzles.length} puzzles → ${outFile} in ${secs}s (retries ${failures}, hints ${(clueSum / puzzles.length).toFixed(1)} per grid (${(clueSum / teamSum).toFixed(2)} per hinted team, ${(startSum / puzzles.length).toFixed(1)} on the start cell); pools ${usable.map((p) => `${p.label}:${p.ents.length}`).join(' ')})`);
  console.log(`  theme (set) share ${(100 * theme / clueSum).toFixed(0)}% (name-initial sets ${(100 * initial / clueSum).toFixed(0)}%); max hints open at once ${maxOpen} (limit ${MAX_OPEN}); clue kinds: ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n} (${(100 * n / clueSum).toFixed(0)}%)`).join(', ')}`);
}

for (const sport of SPORTS) await buildSport(sport);
