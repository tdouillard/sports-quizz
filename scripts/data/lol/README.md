# League of Legends esports data

Produces `data/lol/teams.json`, `data/lol/players.json` and `data/lol/lists.json` (format: `docs/DATA.md`).
Scope: professional play from Season 1 (2011) to the end of 2026: Worlds and MSI, plus the regional leagues
LCK (incl. OGN / LoL Champions Korea / "The Champions"), LPL, LEC (incl. EU LCS / EMEA Championship), LCS (NA LCS),
PCS, LCP, LMS, VCS, CBLOL, LJL and LLA (Liga Latinoamérica).

## Rerun

```sh
node scripts/data/lol/fetch.mjs   # downloads into scripts/data/lol/.cache/ (git-ignored); resumable, page-cached
node scripts/data/lol/build.mjs   # writes data/lol/*.json (minified) and prints counts and warnings
node scripts/data/check.js --sport lol
node scripts/data/lol/spot.mjs [Name ...]   # optional: prints honours, stints and fame for chosen players
```

- A full download from an empty cache took about 25 minutes on the first run (Leaguepedia rate-limits; the script
  retries with backoff). A rerun with the cache takes seconds for the build step and only fetches new pages.
  Delete `scripts/data/lol/.cache/` to force a complete re-download.
- `build.mjs` needs no network. Re-run it alone after editing `tables.mjs` or the build rules.

## Sources and attribution

- **Leaguepedia (League of Legends Esports Wiki)**, <https://lol.fandom.com/>. Cargo API tables used: `Tournaments`,
  `TournamentResults`, `TournamentPlayers`, `ScoreboardPlayers`, `ScoreboardGames`, `Teams`, `Players`, `Tenures`.
  Content is licensed **CC BY-SA 3.0**: credit "Leaguepedia, CC BY-SA 3.0" wherever this data is shown, and keep
  derived data under the same licence (share-alike). Requests send the User-Agent
  `daily-games-data/0.1 (https://github.com/tdouillard/daily-games)`; no contact details.
- **Riot Games Data Dragon** (`ddragon.leagueoflegends.com`, version 16.24.1 at build time): official champion names
  for `extra.signature`. Only names are used.
- **Wikipedia** (parse API): used by hand to cross-check Worlds and MSI history. The scripts do not parse it. Wikipedia
  text is CC BY-SA 4.0.

Everything in `data/lol/` comes from these sources through the scripts, apart from the hand-written tables in
`tables.mjs` listed below.

## How the data is built

1. **Events.** A tournament is in scope when Leaguepedia tags it as the Worlds or MSI main event (2011+), or as a
   primary-level, non-qualifier event of a listed regional league. Play-ins, qualifiers, academy, showmatch and
   pre-season pages are out. Future events (2027 pages with no results yet) are ignored.
2. **Teams.** Each team page is followed through `RenamedTo` to its current name, so all names of one organisation share
   one team id (`T1` covers "SK Telecom T1"). `id` = `lol-<slug>`. Aliases = former names, Leaguepedia shorts and the
   extra shorts in `tables.mjs`. `league` / `group` = the regional league where the team played most often, or `other`.
   `active` = not disbanded on Leaguepedia. Team country = Leaguepedia location; when missing, the most common
   nationality of the team's players.
3. **Players.** Everyone who played a pro game (scoreboard) or won a title. Roster-only names (subs and depth with no
   game data) are left out to stay under 3,000 players. Coaches, analysts and managers are dropped.
   `name` = in-game name. Roster links such as `Loop (Caio Almeida)` are split: the IGN is `Loop` and the real name
   goes to `aliases`. `aliases` also holds the Latin real name, the native-script name and former in-game names
   (`NameLeave`). `positions` = the most common roster roles, mapped to top/jungle/mid/bot/support (ADC/Bot → bot).
   `stints` = Leaguepedia tenures with years; roster years are used where a tenure is missing. `to: null` only when
   Leaguepedia marks the tenure as current. Nationality comes from the Players table; players with no Players row take
   the country of the org they last played for.
4. **Honours.**
   - `worlds` and `msi`: everyone on the winning team's roster for that event (the Main Event page where one exists).
   - `regional-title`: everyone on the winner's roster for each split playoffs page; `league` = region code.
   - `worlds-finals-mvp` is **not** produced (see Known gaps).
5. **Stats.** `worldsAppearances` = Worlds events with a roster spot. `games`, `kda` = (K+A)/max(D,1) and `winRate`
   come from `ScoreboardPlayers` over in-scope events, grouped by in-game name. These are as complete as Leaguepedia's
   scoreboards (some games are missing).
6. **Signature champions** = the three most-played champions in pro games, normalised to Data Dragon names.
7. **Fame** (0–100) comes from an editorial score, then a rank-anchored scale: score = 15 per Worlds title,
   6 per MSI title, 2 per Worlds appearance, 3 per regional title, 0.5 per year in major leagues, and up to 10 for games.
   Rank 1 → 100, rank 200 → 70, rank 600 → 50, last → 0 (piecewise linear). So about 200 players are ≥ 70 and about 600
   are ≥ 50, with few ties at the top.
8. **Lists.**
   - `lol-worlds-finals` and `lol-msi-finals`: year, winner, runner-up. The finals are ordered by year.
   - `lol-lck-champions`, `lol-lpl-champions`, `lol-lec-champions`, `lol-lcs-champions`, `lol-cblol-champions`,
     `lol-vcs-champions`: the winner of each split playoffs (Road-to-MSI, play-in, lock-in and showdown events excluded).
   - Accepted answers for a row = every name the winning org used, its Leaguepedia short and its aliases. So "T1" fills the
     2013, 2015, 2016, 2023, 2024 and 2025 Worlds rows alike.
   - **No Score column.** Final scores derived from ScoreboardGames were wrong in checks (for example 2024 Worlds came
     out as 3-1; Wikipedia gives 3-2), so they were removed rather than published.

## Hand-written tables (`tables.mjs`): approximations by design

- `COUNTRY`: Leaguepedia country names → ISO 3166-1 alpha-2.
- `CITY` / `COUNTRY_CENTRE`: approximate coordinates of org base cities, for the map only. A team whose city is not
  in the table falls back to its country's main city.
- `TEAM_EXTRA`: common shorts and former names of major orgs.
- `COLOURS`: approximate brand colours for about 50 of the best-known orgs; every other team gets the neutral grey
  `#333333` / `#FFFFFF`. Text is forced to black or white when a pair is below WCAG 4.5:1.
- `CHAMP_ALIAS`: champion names that do not match Data Dragon by normalised name.

## Known gaps

- **Worlds Finals MVP**: no MVP table is fetched, so there are no `worlds-finals-mvp` honours and no MVP list.
- **Final scores**: not published (see the lists section). A correct score needs per-series data or a cross-check.
- **`founded`**: not set (Leaguepedia's team table has no founding year).
- **Out-of-scope leagues**: players who only appeared in CIS, Turkish, MENA, Oceanic, Vietnamese or Latin regional
  leagues are excluded, unless they reached Worlds or MSI.
- **Regional champions**: only splits with a playoffs page are counted. Leagues that decided titles on standings alone
  are missing.
- **Team colours and city coordinates**: approximations (see above).
- **Player stats**: games, KDA and win rate cover only what Leaguepedia's scoreboards hold, mainly 2014 onward.
- **Duplicate IDs**: where Leaguepedia has two Players rows with one ID (for example "Uzi", a player and a caster), the
  row with a player role is used.
