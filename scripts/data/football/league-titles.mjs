// Post-step (after build.mjs): derives `league-title` honours for players from the champion lists.
//
//   champion row (lists.json, fb-champions-<cc>: cells [season, champion, runner-up])
//     → season end year Y, and the club (teams.json, matched by name + aliases)
//   + players.json stints: a player gets { kind: 'league-title', year: Y, teamId } when he had a stint at that
//     club covering season Y.
//
// APPROXIMATION: this is squad membership, not a guaranteed medal. A stint covering a season means the player was
// registered at the club during that season; he may not have played, may have left before the title was
// decided, or may have been a loan player who did not get a medal. Wikidata dates are often year-only
// (Jan 1), so a few stints start a season early or late. Treat the counts as "was at the champion", not
// "won the title".
//
// Season years (DATA.md): "2025–26" → 2026, "1931" → 1931. Stints (build.mjs convention) already hold season end
// years: a stint starting in June–December has from = the season that ends the following year. So a stint covers
// every season Y with from <= Y <= to (to = null → 2026, the last finished season). This is inclusive on both
// ends: "from 2009 to 2018" covers the seasons ending 2009..2018.
//
// Loans: a loan stint counts, except in a season where the player had a permanent (non-loan) stint at another
// club: then the loan is treated as a conflict and the permanent club is the one that counts.
//
// Idempotent: all existing `league-title` honours are removed first, then the derived ones are added. Honours are
// sorted by year (stable, so the order of other kinds within a year is kept).
//
// Run alone:  node scripts/data/football/league-titles.mjs
// Called from build.mjs at the end of the build.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(HERE, '..', '..', '..', 'data', 'football');
const LAST_FINISHED_SEASON = 2026; // 2025–26; today is December 2026, the 2026–27 season is not finished
const LIST_COUNTRY = { eng: 'gb-eng', esp: 'es', ita: 'it', ger: 'de', fra: 'fr' };
const LEAGUE_OF = { eng: 'eng', esp: 'esp', ita: 'ita', ger: 'ger', fra: 'fra' };
// club legal/prefix tokens ignored only in the fallback match ("FC Bayern" ~ "Bayern")
const LEGAL = new Set(['fc', 'cf', 'afc', 'ac', 'as', 'ss', 'sc', 'sv', 'fk', 'sk', 'club', 'calcio', 'de', 'the', 'f', 'c', 'bc', 'ud', 'cd', 'sd', 'rc', 'rcd', 'ogc', 'osc', 'tsg', 'vfb', 'vfl', 'sg', 'bv', 'tsv', 'ssc', 'us', 'ssv', 'rb']);

// Former names used on the champion lists that are not in any team's aliases (only matters if a pool player played there).
const FORMER_NAME = {
  'atletico aviacion': 'Atlético Madrid',
  'deportivo la coruna': 'Deportivo de A Coruña',
  'the wednesday': 'Sheffield Wednesday',
  'madrid fc': 'Real Madrid',
  'internazionale': 'Inter Milan',
};

// "2025–26" → 2026; "1899–1900" → 1900; "1931" → 1931. Returns null if unparseable.
export function seasonEndYear(label) {
  const s = String(label ?? '').trim();
  const m = s.match(/^(\d{4})\s*[–—-]\s*(\d{2}|\d{4})$/);
  if (m) {
    const first = Number(m[1]);
    let end = m[2].length === 4 ? Number(m[2]) : Math.floor(first / 100) * 100 + Number(m[2]);
    if (m[2].length === 2 && end <= first) end += 100; // 1999–00 → 2000
    return end;
  }
  if (/^\d{4}$/.test(s)) return Number(s);
  return null;
}

// accent/case/punctuation-insensitive key: "Atlético Madrid" = "atletico madrid", "Brighton & Hove" = "brighton and hove"
export const key = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const coreKey = (s) => key(s).split(' ').filter((w) => w && !LEGAL.has(w)).join(' ');

// Build lookup: key → [team]. Each team is indexed by its name and every alias.
function indexTeams(teams) {
  const byKey = new Map();
  const byCore = new Map();
  const add = (map, k, t) => { if (!k) return; if (!map.has(k)) map.set(k, []); const a = map.get(k); if (!a.includes(t)) a.push(t); };
  for (const t of teams) {
    for (const n of [t.name, ...(t.aliases ?? [])]) { add(byKey, key(n), t); add(byCore, coreKey(n), t); }
  }
  return { byKey, byCore };
}

// Resolve one champion row to the team(s) it names. Returns { teams: [team], why } where teams is the set of
// teams that are the same club (duplicate Wikidata items of one club all count). Ambiguous → teams: [] with why.
export function resolveChampion(names, cc, index, teamsById) {
  const wantLeague = LEAGUE_OF[cc];
  const wantCountry = LIST_COUNTRY[cc];
  let hits = [];
  for (const raw of names) {
    const k = key(FORMER_NAME[key(raw)] ?? raw);
    hits = index.byKey.get(k) ?? [];
    if (hits.length) break;
  }
  if (!hits.length) {
    for (const raw of names) {
      const k = coreKey(FORMER_NAME[key(raw)] ?? raw);
      hits = k ? (index.byCore.get(k) ?? []) : [];
      if (hits.length) break;
    }
  }
  if (!hits.length) return { teams: [], why: 'no team' };
  // several candidates: prefer the list's league, then the list's country
  if (new Set(hits.map((t) => t.id)).size > 1 && hits.length > 1) {
    const inLeague = hits.filter((t) => t.league === wantLeague);
    if (inLeague.length) hits = inLeague;
    else {
      const inCountry = hits.filter((t) => t.country === wantCountry);
      if (inCountry.length) hits = inCountry;
    }
  }
  // duplicate items of one club (same display name) are fine; different clubs are ambiguous
  const clubs = new Set(hits.map((t) => key(t.name)));
  if (clubs.size > 1) return { teams: [], why: `ambiguous: ${[...clubs].join(' / ')}` };
  return { teams: hits.map((t) => teamsById.get(t.id)).filter(Boolean), why: null };
}

const covers = (s, Y) => s.from <= Y && Y <= (s.to ?? LAST_FINISHED_SEASON);

// Pure transform: players (array, mutated in place copy returned), teams, lists → { players, report }
export function deriveLeagueTitles(players, teams, lists) {
  const teamsById = new Map(teams.map((t) => [t.id, t]));
  const index = indexTeams(teams);
  const report = { rows: 0, resolved: 0, unresolved: [], ambiguous: [], removed: 0, added: 0, perPlayer: new Map() };

  // champion rows → { teamId, year } per team (a row can name a club with several duplicate items: all of them)
  const rowsByTeam = new Map(); // teamId → [{ year, cc }]
  for (const list of lists) {
    const m = list.id.match(/^fb-champions-(eng|esp|ita|ger|fra)$/);
    if (!m) continue;
    const cc = m[1];
    for (const row of list.rows) {
      report.rows++;
      const year = seasonEndYear(row.cells[0]);
      const champion = row.cells[1];
      if (!year) { report.unresolved.push(`${cc} ${row.cells[0]} ${champion} (bad season)`); continue; }
      // some list cells keep a wikitext leftover: 'Paris Saint-Germain group="nb"' → 'Paris Saint-Germain'
      const clean = (s) => String(s ?? '').replace(/\s*group="[^"]*"/g, '').trim();
      const names = [champion, ...(row.accept ?? [])].map(clean);
      const r = resolveChampion(names, cc, index, teamsById);
      if (!r.teams.length) {
        if (r.why === 'no team') report.unresolved.push(`${cc} ${row.cells[0]} ${champion}`);
        else report.ambiguous.push(`${cc} ${row.cells[0]} ${champion} → ${r.why}`);
        continue;
      }
      report.resolved++;
      for (const t of r.teams) {
        if (!rowsByTeam.has(t.id)) rowsByTeam.set(t.id, []);
        rowsByTeam.get(t.id).push({ year, cc });
      }
    }
  }

  const out = players.map((p) => {
    const { honours: old = [], ...rest } = p;
    const kept = old.filter((h) => h.kind !== 'league-title');
    report.removed += old.length - kept.length;
    const stints = p.stints ?? [];
    const derived = [];
    const seen = new Set();
    for (const s of stints) {
      const titles = rowsByTeam.get(s.teamId);
      if (!titles) continue;
      for (const { year } of titles) {
        if (!covers(s, year)) continue;
        // a loan is a conflict in a season where he had a permanent stint at another club: that club counts
        if (s.loan && stints.some((t) => !t.loan && t.teamId !== s.teamId && covers(t, year))) continue;
        const k = `${year}|${s.teamId}`;
        if (seen.has(k)) continue;
        seen.add(k);
        derived.push({ kind: 'league-title', year, teamId: s.teamId });
      }
    }
    report.added += derived.length;
    if (derived.length) report.perPlayer.set(p.id, derived.length);
    const honours = [...kept, ...derived].sort((a, b) => a.year - b.year); // Array.prototype.sort is stable
    // keep the original key order: honours go where they were (after stints, before stats), or at the end
    const result = {};
    for (const [k, v] of Object.entries(p)) {
      if (k === 'honours') { if (honours.length) result.honours = honours; }
      else result[k] = v;
    }
    if (!('honours' in result) && honours.length) result.honours = honours;
    return result;
  });
  return { players: out, report };
}

// Reads data/football/{players,teams,lists}.json, rewrites players.json. Returns the report.
export function applyLeagueTitles(dir = DATA_DIR) {
  const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const players = read('players.json');
  const { players: out, report } = deriveLeagueTitles(players, read('teams.json'), read('lists.json'));
  writeFileSync(join(dir, 'players.json'), JSON.stringify(out));
  return { report, count: out.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { report } = applyLeagueTitles();
  const log = (...a) => console.error(...a);
  log(`champion rows ${report.rows}, resolved ${report.resolved}`);
  log(`league-title honours: removed ${report.removed} old, added ${report.added}`);
  log(`unresolved (no team in teams.json; harmless if no pool player played there): ${report.unresolved.length}`);
  for (const u of report.unresolved) log(`  - ${u}`);
  log(`ambiguous rows (skipped): ${report.ambiguous.length}`);
  for (const u of report.ambiguous) log(`  - ${u}`);
}
