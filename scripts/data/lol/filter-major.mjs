// Scope filter for the LoL data: only the four major leagues (LCK, LPL, LEC, LCS, with their former names) and the
// Worlds / MSI events their teams won. Post-processes data/lol/{teams,players,lists}.json in place (minified JSON).
// Needs no Leaguepedia cache, so it can be run on the existing data:
//   node scripts/data/lol/filter-major.mjs
// build.mjs calls applyMajorScope() too, so a full rebuild gives the same scope.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const MAJOR_LEAGUES = ['lck', 'lpl', 'lec', 'lcs'];
// Lists kept: Worlds and MSI finals, and the split champions of the four major leagues. Anything else is dropped.
const KEEP_LIST = /^lol-(worlds-finals|msi-finals|(lck|lpl|lec|lcs)-champions)$/;
const CURRENT_YEAR = 2026;

// Rank-anchored fame, as in build.mjs: rank 0 → 100, rank 200 → 70, rank 600 → 50, last → 0 (piecewise linear).
// The anchors are absolute ranks, so ~200 players stay ≥ 70 and ~600 ≥ 50 in the smaller pool.
const fameAt = (r, n) => {
  if (r === 0) return 100;
  if (r <= 200) return 99 - ((r - 1) * 29) / 199;
  if (r <= 600) return 70 - ((r - 200) * 20) / 400;
  return Math.max(0, 50 - ((r - 600) * 50) / Math.max(n - 600, 1));
};

// Editorial score, same weights as build.mjs: 15 per Worlds title, 6 per MSI title, 2 per Worlds appearance,
// 3 per regional title, 0.5 per career year, up to 10 for games. Computed on the scoped data (only kept stints
// and honours count).
export function scoreOf(p) {
  const honours = p.honours ?? [];
  const count = (kind) => honours.filter((h) => h.kind === kind).length;
  const stints = p.stints ?? [];
  const years = stints.length
    ? Math.max(...stints.map((s) => s.to ?? CURRENT_YEAR)) - Math.min(...stints.map((s) => s.from)) + 1
    : 0;
  const games = p.stats?.games ?? 0;
  return 15 * count('worlds') + 6 * count('msi') + 2 * (p.stats?.worldsAppearances ?? 0)
    + 3 * count('regional-title') + 0.5 * years + Math.min(games, 800) / 80;
}

// Pure function: returns the scoped { teams, players, lists } plus a report. Inputs are not mutated.
export function applyMajorScope({ teams, players, lists }) {
  const keptTeams = teams.filter((t) => MAJOR_LEAGUES.includes(t.league));
  const keptIds = new Set(keptTeams.map((t) => t.id));

  const scopedPlayers = [];
  for (const p of players) {
    const stints = (p.stints ?? []).filter((s) => keptIds.has(s.teamId));
    if (!stints.length) continue; // no stint on a kept team: out of scope
    const honours = (p.honours ?? []).filter((h) => {
      if (h.teamId && !keptIds.has(h.teamId)) return false; // honour of a dropped team
      if (h.kind === 'regional-title' && !MAJOR_LEAGUES.includes(h.league)) return false; // regional title outside the four
      return true;
    });
    scopedPlayers.push({ ...p, stints, honours });
  }

  // Fame: rank over the scoped pool (ties keep the previous order), then sort as build.mjs does.
  const ranked = scopedPlayers
    .map((p, i) => ({ p, i, score: scoreOf(p) }))
    .sort((a, b) => b.score - a.score || a.i - b.i);
  const n = ranked.length;
  ranked.forEach(({ p }, r) => { p.fame = Math.round(fameAt(r, n)); });
  scopedPlayers.sort((a, b) => b.fame - a.fame || a.name.localeCompare(b.name));

  const scopedLists = lists.filter((l) => KEEP_LIST.test(l.id));

  // Every remaining reference must point at a kept team.
  for (const p of scopedPlayers) {
    for (const s of p.stints) if (!keptIds.has(s.teamId)) throw new Error(`stint ${s.teamId} of ${p.id} is not a kept team`);
    for (const h of p.honours) if (h.teamId && !keptIds.has(h.teamId)) throw new Error(`honour ${h.teamId} of ${p.id} is not a kept team`);
  }

  return {
    teams: keptTeams,
    players: scopedPlayers,
    lists: scopedLists,
    report: {
      teamsBefore: teams.length, teamsAfter: keptTeams.length,
      playersBefore: players.length, playersAfter: scopedPlayers.length,
      famousBefore: players.filter((p) => p.fame >= 70).length,
      famousAfter: scopedPlayers.filter((p) => p.fame >= 70).length,
      listsBefore: lists.length, listsAfter: scopedLists.length,
      teamsWithoutPlayers: keptTeams.filter((t) => !scopedPlayers.some((p) => p.stints.some((s) => s.teamId === t.id))).length,
    },
  };
}

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'data', 'lol');

export function main(dir = DATA_DIR) {
  const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const out = applyMajorScope({ teams: read('teams.json'), players: read('players.json'), lists: read('lists.json') });
  const write = (f, v) => writeFileSync(join(dir, f), JSON.stringify(v));
  write('teams.json', out.teams);
  write('players.json', out.players);
  write('lists.json', out.lists);
  const r = out.report;
  console.log(`teams ${r.teamsBefore} → ${r.teamsAfter} (${r.teamsWithoutPlayers} kept teams with no player)`);
  console.log(`players ${r.playersBefore} → ${r.playersAfter}`);
  console.log(`players with fame ≥ 70: ${r.famousBefore} → ${r.famousAfter}`);
  console.log(`lists ${r.listsBefore} → ${r.listsAfter}: ${out.lists.map((l) => `${l.id}:${l.rows.length}`).join(', ')}`);
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
