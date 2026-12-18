# NBA dataset (`data/nba/`)

Builds `teams.json`, `players.json` and `lists.json` for the NBA quiz from open sources.
Format: `docs/DATA.md`. Node 20+, no npm dependencies.

## Run

```sh
node scripts/data/nba/build.js          # full pipeline, then validates data/nba
node scripts/data/nba/build.js --fresh  # empties .cache/ first (full re-download; slow)
npm run check:data -- --sport nba       # validation only
```

Steps (each can be run alone with `node scripts/data/nba/<step>.js`):

| Step | Script | Writes |
|---|---|---|
| 1 | `build-teams.js` | `data/nba/teams.json`, `.cache/teams-index.json`, `.cache/team-names.json`, `.cache/team-nicknames.json` |
| 2 | `build-players.js` (uses `rosters.js`, `champions.js`) | `data/nba/players.json` |
| 3 | `build-lists.js` (uses `champions.js`) | `data/nba/lists.json` |

`rosters.js` can be run alone to fill the roster cache: `node scripts/data/nba/rosters.js`
(about 1,800 Wikipedia season pages on a first run; interrupting it is safe, a rerun resumes).

Downloads are cached in `scripts/data/nba/.cache/` (git-ignored). A rerun with a warm cache takes a few minutes;
a cold run takes about an hour, mostly the Wikipedia season pages (polite pace, about one request per second).

## Sources

All sources are open. Nothing is scraped from Basketball-Reference or stats.nba.com, and no value is typed in by hand
except the editorial constants listed below.

- **Wikidata** (CC0): SPARQL (`query.wikidata.org`) for player memberships in franchises (P54, with P580/P582
  qualifiers), basketball players (P106 = Q3665646), and sitelink counts; `wbgetentities` for birth date (P569),
  position (P413), height (P2048), shirt number (P1618), citizenship (P27 → ISO code via P297), college (P69),
  draft (P647 with P585 year and P1352 pick), nicknames (P1449), pseudonyms (P742), Naismith Hall of Fame (P166/P463);
  city coordinates (P625), country (P17), US state (P131 → P300); team labels.
- **Wikipedia** (CC BY-SA, `en.wikipedia.org` API):
  - "List of NBA champions" (champions, Finals winners and runners-up by result)
  - "List of defunct NBA teams" and "List of relocated NBA teams" (franchise lineage, years, cities)
  - each current franchise article's infobox (current city, founding year)
  - season pages "<season> <franchise> season" (**Roster** section, `{{player2}}` entries): the source of every
    player's stints (season by season) and of the champion honours
  - "NBA Most Valuable Player Award", "NBA Finals Most Valuable Player Award", "NBA Rookie of the Year Award",
    "NBA Defensive Player of the Year Award", "List of NBA annual scoring leaders", "List of first overall NBA draft picks"

## Editorial constants (not from a source)

`teams-meta.js` holds, for the 30 current franchises: the conference and division, the official three-letter code,
brand colours (`bg`/`fg`, the text colour is chosen by contrast), the mascot type tag (`mascot-animal` etc.), and the
Wikipedia article title. `RENAMES` (name changes inside one franchise, e.g. Washington Bullets → Wizards) and
`CITY_TITLE` (city articles for old names) are also hand-written; `build-teams.js` checks that every renamed name
exists in the sourced lineage tables. Everything else (history, coordinates, countries, states, founding year) is fetched.

## Rules used

- **Eras**: BAA 1946–47 onwards. Years are season end years (1946–47 → 1947). The last season is 2025–26 (year 2026).
- **Franchise identity**: lineage from the Wikipedia relocation and defunct tables. A former name is a `history`
  entry only when it has years and coordinates; renames become `aliases`. Defunct franchises have `active: false`
  and an id from their nickname (`nba-bullets`); current ones use the code (`nba-lal`).
- **Stints**: runs of consecutive roster seasons per franchise. A run ending in 2026 with a current franchise
  has `to: null`. Wikidata dated memberships are used only for franchises with no roster evidence.
- **Champion honours**: the champion team's season roster on Wikipedia. A roster name is matched to a player by
  English label; when several players share it, the one who was with that franchise that season is taken.
- **Other honours**: MVP, Finals MVP, ROY, DPOY and scoring champion from the Wikipedia award tables; Hall of Fame
  from Wikidata.
- **Positions**: Wikidata position (P413) mapped to G (guard), F (forward), C (centre); combined positions keep
  every letter.
- **Fame**: notability = `10 × log10(1 + sitelinks)` + honours (MVP 25, Finals MVP 12, champion 6, All-Star selection 3,
  scoring title 10, DPOY 8, ROY 5, Hall of Fame 20) + 0.8 per distinct season played. Players are ranked by it with a
  strict scale: ranks 1–250 get 70–100, ranks 251–700 get 50–70, the rest 0–50 (three decimals, no ties). So exactly
  250 players are ≥ 70 and 700 are ≥ 50.
- **All-Star / Hall of Fame / draft**: from the Wikipedia pages "<year> NBA All-Star Game" (roster sections, players
  only), "List of players in the Naismith Memorial Basketball Hall of Fame" (inductees table) and "<year> NBA draft" /
  "<year> BAA draft" (Pick and Player columns). Players are matched by Wikipedia link title (QID). Players without a
  draft row get no `extra.draft` (unknown). The 1947–49 BAA drafts and 35 draft seasons have no Pick column, so they
  contribute nothing.
- **Disambiguation**: players with the same name and the same birth date, or a shared franchise season, are merged.
  Other same-name players get a `disambig` field such as `(born 1975)`; `name` is unchanged.
- **Season names**: a franchise's season pages are named as it was in that season (`SEASON_NAMES` in
  `teams-meta.js`, e.g. Charlotte Bobcats 2004–14), so pages are not mixed between franchises.
- **Stats**: not included. No open source gives career totals, so `stats` is omitted.
- **Draft**: from Wikidata (P647). `draft` is `null` where Wikidata has no drafted-by statement.
- **Lists**: every row comes from a fetched page. Franchise names are matched by name and year (two "Baltimore
  Bullets" franchises exist). `accept` holds the name at the time and the franchise nickname.

## Known gaps (build of 2026-12-18)

- 3,797 players, 1,106 with fame ≥ 70. 564 Wikidata basketball players with no roster match were dropped (no stints).
- 161 of 1,824 franchise-seasons have no roster page (mostly 1946–1960 defunct clubs); their players are missing
  for those seasons only.
- `draft`: no player has one. Wikidata's drafted-by statements carry no pick number (P1352) in this data, and a
  missing pick is not stored as "undrafted", so the field is left out.
- `honours` of kind `hof` are sparse (15 players): Wikidata's Naismith statements are incomplete.
- `stats` are omitted (no open source gives career totals).
- 21 player names occur twice (different people, or duplicate Wikidata items with different birth dates).
- LeBron James has a 2026 roster entry with both Lakers and 76ers; this is taken as the source says.
- `scripts/data/nba/spotcheck.mjs` prints the first 20 fame ranks and checks a list of famous players.
