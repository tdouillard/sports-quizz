# Olympics data pipeline

Builds `data/olympics/{teams,players,lists,editions}.json` (format: `docs/DATA.md`) from open sources only.

```sh
node scripts/data/olympics/build.js            # uses .cache/ when present
node scripts/data/olympics/build.js --refresh  # re-download everything
node scripts/data/check.js --sport olympics    # validate
```

Node 20+, no dependencies. A first run takes roughly **20–30 min** (Wikidata is queried at 1 request per 1.1 s,
Wikipedia at 3 per second, about 800 requests); later runs read `.cache/` and take about 1 min.
`.cache/` is git-ignored and holds the raw responses.

## Sources and licences

| Source | Used for | Licence |
|---|---|---|
| Wikidata SPARQL (`query.wikidata.org`) | city coordinates (P625, walking up P131 only when a city has none); IOC country codes (P984), ISO (P297), capitals (P36), continents (P30), flag colours (P462/P465); athletes' humans (P31 Q5), birth date (P569 + precision), height (P2048), sitelinks | CC0 |
| English Wikipedia – "List of Olympic Games host cities" | host city of each Games (display name as the table gives it; "Milan–Cortina d'Ampezzo" for 2026); the country printed for it, mapped to the ISO code at the time (`HOST_COUNTRY` in `config.js`) | CC BY-SA 4.0 |
| English Wikipedia – "List of Olympic medalists in …" pages (category *Lists of Summer/Winter Olympic medalists by sport*) | every gold/silver/bronze medal per Games and event, athletes (links), NOC (flag templates), team squads for team sports | CC BY-SA 4.0 |
| English Wikipedia – `{{Olympic medalists in …}}` templates | event tables transcluded into the athletics lists | CC BY-SA 4.0 |
| English Wikipedia – `<year> Summer Olympics medal table` | top nation per Summer Games (`gold_XXX = n`) | CC BY-SA 4.0 |
| English Wikipedia – pageprops (`wikibase_item`) | athlete title → Wikidata QID | CC BY-SA 4.0 |

Not used: Olympedia (no API and terms exclude scraping), and no GitHub datasets.
Wikidata medal statements were checked and rejected: for the 2008 Games only ~80 of ~300 events carried a
silver or bronze rank, so medals come from the Wikipedia lists.

## Scope and rules

- Summer and Winter Games from Athens 1896 to Milano Cortina 2026. Youth Olympic Games, the 1906 Intercalated
  Games, art competitions and cancelled Games (no medal rows) are excluded.
- `config.js` holds the year-aware IOC-code mapping: `ROC` is the Republic of China (Taiwan) until 1976 and
  Russia from 2020; `GER` is West Germany (`FRG`) in 1968–1988; `CZE` before 1994 is `TCH`; `JUG`/`YUS` are `YUG`; `CHE`/`CZS` are `TCH`;
  `OAR`/`AIN` (neutral athletes) are mapped to `oly-rus` and the team is tagged `neutral-athletes-2018-2024`.
- `TEAM_OVERRIDES` holds display names and ISO codes that Wikidata cannot give for historic states (East Germany
  `dd`, Czechoslovakia `cs`, Yugoslavia `yu`, Soviet Union `su`, Unified Team `su`) as set by the brief,
  plus short aliases ("Team GB").
- Players are chosen from the medallists: every athlete with ≥ 2 medals, every gold medallist in a popular sport
  (`POPULAR_SPORTS`), and anyone with ≥ 60 Wikidata sitelinks; capped at 5000 by score.
- `fame` = percentile (0–100) of `log10(1 + sitelinks) × 25 + 2 × medals + 2 × golds`, across all resolved medallists.
- Stints run from an athlete's first to last Games per national team.
- Team colours come from Wikidata flag colours (P462) when two are present; otherwise from a fixed palette.
  Every pair is checked for contrast ≥ 4.5.

## Output checks

`build.js` prints the count of rows dropped at each step (unknown edition, unknown NOC, unresolved title,
non-human). `check.js --sport olympics` must report no errors.
