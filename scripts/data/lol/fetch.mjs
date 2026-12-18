// Step 1 of the LoL pipeline: download raw open data (Leaguepedia Cargo + Data Dragon) into .cache/.
// Re-running reuses the cache; delete scripts/data/lol/.cache to refresh.
import { cargoAll, cachedJson, classify, orPages, sqlQuote, CACHE } from './lib.mjs';
import { join } from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';

const readRosters = () => readdirSync(CACHE)
  .filter((f) => /^rosters-\d+\.json$/.test(f))
  .flatMap((f) => JSON.parse(readFileSync(join(CACHE, f), 'utf8')));

const t0 = Date.now();
const tournaments = await cargoAll('tournaments', {
  tables: 'Tournaments',
  fields: 'Name,OverviewPage,League,Region,Year,TournamentLevel,IsPlayoffs,IsQualifier,DateStart',
  where: "TournamentLevel='Primary' OR League='World Championship' OR League='Mid-Season Invitational'",
});
const major = tournaments.filter((t) => classify(t));
console.log(`major tournaments: ${major.length}`);
const pages = major.map((t) => t.OverviewPage);
// Players' and teams' data needs all rows of these tables (small enough); results only for majors.
// Results (winner and runner-up) for the in-scope events only, batched by page.
for (let i = 0, n = 0; i < pages.length; i += 25, n++) {
  await cargoAll(`results-${String(n).padStart(3, "0")}`, {
    tables: 'TournamentResults',
    fields: 'OverviewPage,Event,Team,Place,Date',
    where: `(${orPages(pages.slice(i, i + 25))}) AND (Place='1' OR Place='2')`,
  });
}
// Worlds/MSI results sit on the base page (e.g. "2024 Season World Championship") while rosters sit on /Main Event.
const bases = [...new Set(pages.filter((p) => p.endsWith('/Main Event')).map((p) => p.replace(/\/Main Event$/, '')))];
for (let i = 0, n = 0; i < bases.length; i += 25, n++) {
  await cargoAll(`results-base-${String(n).padStart(3, '0')}`, {
    tables: 'TournamentResults',
    fields: 'OverviewPage,Event,Team,Place,Date',
    where: `(${orPages(bases.slice(i, i + 25))}) AND (Place='1' OR Place='2')`,
  });
}
// Rosters (who played for which team at each major event), batched by page.
const B = 25;
for (let i = 0, n = 0; i < pages.length; i += B, n++) {
  await cargoAll(`rosters-${String(n).padStart(3, '0')}`, {
    tables: 'TournamentPlayers',
    fields: 'OverviewPage,Team,Player,Role',
    where: orPages(pages.slice(i, i + B)),
  });
}
// Per-game scoreboard (for the final-series score of Worlds/MSI) and per-player aggregates.
const scoreFields = 'Name,Champion,PlayerWin,COUNT(*)=N,SUM(Kills)=K,SUM(Deaths)=D,SUM(Assists)=A';
for (let i = 0, n = 0; i < pages.length; i += B, n++) {
  await cargoAll(`scoreboard-${String(n).padStart(3, '0')}`, {
    tables: 'ScoreboardPlayers',
    fields: scoreFields,
    where: orPages(pages.slice(i, i + B)),
    group_by: 'Name,Champion,PlayerWin',
  });
}
const finals = major.filter((t) => classify(t).kind !== 'regional').map((t) => t.OverviewPage); // Worlds/MSI only
for (let i = 0, n = 0; i < finals.length; i += B, n++) {
  await cargoAll(`games-${String(n).padStart(3, '0')}`, {
    tables: 'ScoreboardGames',
    fields: 'Team1,Team2,WinTeam,Team1Score,Team2Score,DateTime_UTC,OverviewPage',
    where: orPages(finals.slice(i, i + B)),
  });
}
// Whole tables (paged): teams, players, stints (Tenures).
await cargoAll('teams', {
  tables: 'Teams',
  fields: 'Name,Short,Location,Region,IsDisbanded,RenamedTo',
});
await cargoAll('players', {
  tables: 'Players',
  fields: 'ID,Name,NativeName,NameFull,Country,Nationality,NationalityPrimary,Birthdate,Role,RoleLast,IsRetired,IsPersonality,IsTrainee,IsSubstitute',
});
// Stints only for roster players (the whole Tenures table is ~90k rows), batched by player.
const rosterNames = [...new Set(readRosters().map((r) => r.Player))].filter(Boolean).sort();
for (let i = 0, n = 0; i < rosterNames.length; i += 40, n++) {
  await cargoAll(`tenures-${String(n).padStart(3, '0')}`, {
    tables: 'Tenures',
    fields: 'Player,Team,DateJoin,DateLeave,IsCurrent,NameLeave',
    where: rosterNames.slice(i, i + 40).map((p) => `Player=${sqlQuote(p)}`).join(' OR '),
  });
}

// Riot Data Dragon: official champion names.
const versions = await cachedJson('ddragon-versions', 'https://ddragon.leagueoflegends.com/api/versions.json');
const v = versions[0];
await cachedJson(`ddragon-champions-${v}`, `https://ddragon.leagueoflegends.com/cdn/${v}/data/en_US/champion.json`);
console.log(`Data Dragon ${v}`);
console.log(`done in ${((Date.now() - t0) / 60000).toFixed(1)} min`);
