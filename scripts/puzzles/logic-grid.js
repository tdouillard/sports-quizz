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
const { generatePuzzle, failureReason } = await import(GAME + 'generate.js');
const { entityFromTeam, entityFromEdition, assignNicks } = await import(GAME + 'clues.js');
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

/* Grid shapes by number of tiles (rows × cols). */
const GRIDS = [[30, [6, 5]], [20, [4, 5]], [18, [3, 6]], [16, [4, 4]], [15, [3, 5]], [12, [3, 4]], [10, [2, 5]], [9, [3, 3]], [8, [2, 4]], [6, [2, 3]]];
const gridFor = (n) => GRIDS.find(([size]) => size <= n);

const readJSON = async (rel) => {
  const p = join(dataDir, rel);
  if (!existsSync(p)) return null;
  return JSON.parse(await readFile(p, 'utf8'));
};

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
  const players = ((await readJSON(`${sport}/players.json`)) || []).filter((p) => (p.fame ?? 0) >= 60);
  const byLeague = (leagues) => teams.filter((t) => leagues.includes(t.league));
  let pools = [];
  if (sport === 'nba') pools = [{ label: 'nba', ents: teams }];
  if (sport === 'football') {
    pools = ['eng', 'esp', 'ita', 'ger', 'fra'].map((l) => ({ label: l, ents: byLeague([l]) })).filter((p) => p.ents.length >= 8);
  }
  if (sport === 'lol') {
    pools = [['lck', 'lec'], ['lck', 'lpl']].map((ls) => ({ label: ls.join('+'), ents: byLeague(ls) })).filter((p) => p.ents.length >= 8);
  }
  if (!pools.length) pools = [{ label: 'all', ents: teams }];
  return { target: sport === 'nba' ? 30 : 20, pools: pools.map((p) => ({ ...p, ents: p.ents.map(entityFromTeam) })), players };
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
  let clueSum = 0, unclued = 0;
  for (let i = 0; i < COUNT; i++) {
    const pool = usable[i % usable.length];
    const size = Math.min(info.target, pool.ents.length);
    const [N, [rows, cols]] = gridFor(size);
    let res = null;
    for (let retry = 0; retry < 6 && !res; retry++) {
      const rng = mulberry32(hashString(`logic-grid:${sport}:${i}:${retry}`));
      const ents = assignNicks(shuffle(rng, pool.ents).slice(0, N).map((e) => ({ ...e })));
      const ids = new Set(ents.map((e) => e.id));
      const players = info.players.filter((p) => (p.stints || []).every((s) => ids.has(s.teamId)));
      const id = `${sport}-${String(i + 1).padStart(3, '0')}`;
      res = generatePuzzle({ id, pool: ents, players, rows, cols, rng });
      if (!res) failures++;
    }
    if (!res) throw new Error(`${sport} #${i + 1}: no unique grid after retries (${failureReason()})`);
    puzzles.push(res.puzzle);
    clueSum += res.stats.clues;
    unclued += res.stats.unclued;
    for (const [k, n] of Object.entries(res.stats.kinds)) kinds[k] = (kinds[k] ?? 0) + n;
  }
  const outDir = join(ROOT, 'puzzles/logic-grid', fixtures ? 'fixtures' : '');
  await mkdir(outDir, { recursive: true });
  const outFile = join(outDir, `${sport}.json`);
  await writeFile(outFile, JSON.stringify(puzzles));
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`${sport}: ${puzzles.length} puzzles → ${outFile} in ${secs}s (retries ${failures}, avg clues ${(clueSum / puzzles.length).toFixed(1)}, unclued ${unclued}, pools ${usable.map((p) => `${p.label}:${p.ents.length}`).join(' ')})`);
  console.log(`  clue kinds: ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
}

for (const sport of SPORTS) await buildSport(sport);
