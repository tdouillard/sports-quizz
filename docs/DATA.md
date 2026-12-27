# Data format (contract between data scripts and games)

Every sport has the same files in `data/<sport>/` (`<sport>` = `nba` | `football` | `olympics` | `lol`):

| File | Content |
|---|---|
| `teams.json` | array of **Team** (clubs, franchises, esports orgs; for the Olympics: national teams / NOCs) |
| `players.json` | array of **Player** (players, athletes, pros) |
| `lists.json` | array of **List** for "Fill the list" |
| `editions.json` | Olympics only: array of **Edition** (each Games) |

Files are **minified JSON**, UTF-8. `players.json` ≤ 3 MB, `teams.json` ≤ 1 MB. Validate with `npm run check:data`.
Data is produced by `scripts/data/<sport>/*.js` (Node 20+, no dependency) from open sources; the raw downloads go to
`scripts/data/<sport>/.cache/` (git-ignored), never to `data/`. Generated files carry no secret and no API key.

**Eras: from the start of each sport.** NBA from 1946–47 (BAA). Football from each league's first season (England
1888, Italy 1898/Serie A 1929, Spain 1929, France 1932, Bundesliga 1963 plus earlier German champions in lists).
Olympics from 1896, Summer and Winter. LoL from 2011 (Season 1).

## Team
```jsonc
{
  "id": "nba-lal",                // "<sport-prefix>-<slug>", unique, stable. Prefixes: nba, fb, oly, lol
  "name": "Los Angeles Lakers",   // current or last name
  "short": "LAL",                 // 2–4 chars, shown in the monogram
  "aliases": ["Lakers", "Minneapolis Lakers"],  // other accepted names (former names, nicknames)
  "country": "us",                // ISO 3166-1 alpha-2, lowercase; football subdivisions: gb-eng, gb-sct, gb-wls, gb-nir
  "city": "Los Angeles",
  "lat": 34.043, "lng": -118.267, // home city or venue
  "colours": ["#552583", "#FDB927"],  // background, text: must be readable together (contrast ≥ 4.5)
  "founded": 1947,
  "league": "nba",                // nba | eng | esp | ita | ger | fra | other (football) | lck | lpl | lec | lcs | … | oly
  "group": "west",                // NBA: east | west. Football: same as country. LoL: region code. Olympics: continent (eu, as, af, am, oc)
  "division": "pacific",          // optional (NBA)
  "active": true,                 // false for defunct franchises/clubs/orgs
  "history": [                    // optional: former names/cities, oldest first (relocations matter for career maps)
    { "name": "Minneapolis Lakers", "city": "Minneapolis", "lat": 44.98, "lng": -93.27, "from": 1947, "to": 1960 }
  ],
  "tags": ["mascot-animal"]       // optional free tags for the logic grid clues (e.g. mascot type, "texas", "capital-city")
}
```
Football: every club that appears in a player's career is a team, also outside the top 5 leagues (`league: "other"`).

## Player
```jsonc
{
  "id": "nba-lebron-james",       // "<prefix>-<slug>", unique, stable
  "name": "LeBron James",
  "aliases": ["King James"],      // accepted alternative names (birth name, nickname, mononym like "Ronaldinho")
  "fame": 98,                     // 0–100, percentile of notability within the sport (Wikidata sitelinks, titles…).
                                  // Daily answers use fame ≥ 70 (easy) / ≥ 50 (medium); search shows famous first.
  "nationality": ["us"],          // ISO codes (see Team.country), main one first
  "born": "1984-12-30",           // ISO date or "1984" when only the year is known; null if unknown
  "positions": ["F"],             // nba: G F C · football: GK DF MF FW · lol: top jungle mid bot support · olympics: sport slug (athletics, swimming…)
  "heightCm": 206,                // optional
  "number": 23,                   // optional, best-known shirt number
  "stints": [                     // career, oldest first. to = null → current. Olympics: national team per Games span
    { "teamId": "nba-cle", "from": 2003, "to": 2010 },
    { "teamId": "nba-mia", "from": 2010, "to": 2014 },
    { "teamId": "nba-cle", "from": 2014, "to": 2018 },
    { "teamId": "nba-lal", "from": 2018, "to": null, "loan": false }
  ],
  "honours": [                    // canonical kinds below; teamId when the honour belongs to a team
    { "kind": "champion", "year": 2012, "teamId": "nba-mia" },
    { "kind": "mvp", "year": 2009 }
  ],
  "stats": { "pts": 41000, "reb": 11500, "ast": 11000, "games": 1500 },  // career totals, sport keys below
  "extra": { "college": null, "draft": { "year": 2003, "pick": 1 } }      // sport-specific, see below
}
```
Years are **season end years** for leagues that span two years (2015–16 → 2016), calendar years otherwise.

### Honour kinds
| Sport | Kinds |
|---|---|
| nba | `champion` (teamId), `mvp`, `finals-mvp`, `all-star`, `roy`, `dpoy`, `scoring-champ`, `hof` |
| football | `league-title` (teamId), `ucl` (European Cup / Champions League, teamId), `ballon-dor`, `world-cup`, `euro`, `copa-america`, `afcon`, `golden-boot` (league top scorer), `cup` (domestic cup, teamId) |
| olympics | `gold`, `silver`, `bronze` with `edition` ("2008-summer") and `event` ("100 m") |
| lol | `worlds` (teamId), `msi` (teamId), `regional-title` (teamId, plus `league`), `worlds-finals-mvp` |

### Stats keys (all optional, career totals)
| Sport | Keys |
|---|---|
| nba | `games`, `pts`, `reb`, `ast`, `ppg` |
| football | `apps`, `goals` (league), `caps`, `intlGoals` |
| olympics | `medals`, `golds` (derived from honours, still stored) |
| lol | `worldsAppearances`, `games`, `kda`, `winRate` |

### `extra` by sport
| Sport | Keys |
|---|---|
| nba | `college` (string or null), `draft` `{ year, pick }` (pick null = undrafted) |
| football | `foot` ("left"/"right") optional |
| olympics | `events` (string[]), `season` ("summer"/"winter"/"both") |
| lol | `signature` (up to 3 champion names, most played first), `ign` (in-game name; `name` is the IGN too, `aliases` holds the real name) |

## Edition (Olympics)
```jsonc
{ "id": "2008-summer", "year": 2008, "season": "summer", "city": "Beijing", "country": "cn", "lat": 39.9, "lng": 116.4 }
```

## List ("Fill the list")
```jsonc
{
  "id": "nba-champions",
  "title": { "en": "NBA champions", "fr": "Champions NBA", "de": "NBA-Meister" },
  "headers": { "en": ["Year", "Champion", "Runner-up"], "fr": ["Année", "Champion", "Finaliste"], "de": ["Jahr", "Meister", "Finalist"] },
  "answerCol": 1,                 // the column the player must find; other columns are shown
  "minutes": 8,                   // time limit
  "rows": [
    { "cells": ["1947", "Philadelphia Warriors", "Chicago Stags"], "accept": ["Philadelphia Warriors", "Warriors"] }
  ]
}
```
- `accept`: every name that fills this row, without accents worries (matching ignores case, accents, punctuation).
  Typing one accepted name fills **every** row that accepts it (typing "Lakers" fills all Lakers years), so put the
  short franchise name in `accept` only when that is wanted.
- At least 6 lists per sport. Every row must come from a source checked at build time (Wikipedia/Wikidata), never from memory.
- Seasons up to the latest finished one (today is December 2026).

## Photos (Photo memory)
`data/photos/` is not a sport: it is the picture set of the all-sports game Photo memory (`sports: ['all']`).

- `data/photos/index.json`: minified JSON array of **Photo**. At least **58** photos (error below), a warning under **150**.
- `data/photos/img/<id>.webp`: one image per photo, **400 × 400** square WebP, **at most 80 KB** each and **9 MB** in total.
  The file name is the id. No image may be left without an entry (orphan).
- **Only public domain or CC0 pictures** from Wikimedia Commons. Nothing else: CC BY, CC BY-SA, NC, ND and other licences
  are rejected. Raw downloads go to `scripts/data/photos/.cache/` (git-ignored), never to `data/`.

```jsonc
{
  "id": "camp-nou",                 // slug [a-z0-9-]+, unique, = image file name
  "cat": "venue",                   // venue | athlete | action | equipment | place
  "name": { "en": "Camp Nou", "fr": "Camp Nou", "de": "Camp Nou" },
  "credit": {                       // plain text, no HTML
    "author": "Jane Doe",           // non-empty; "Unknown" when the author is not known
    "licence": "CC0",               // Public domain | Public Domain Mark | PD-… | CC0 (a version suffix is allowed, e.g. "CC0 1.0")
    "licenceUrl": "https://creativecommons.org/publicdomain/zero/1.0/",  // https URL, or null (public domain)
    "source": "https://commons.wikimedia.org/wiki/File:..."              // must start with https://commons.wikimedia.org/
  }
}
```
Validate with `npm run check:data` (it checks the fields, the licence, the images, the sizes and the counts; the image
checks and counts apply to `data/photos/` only, not to fixtures). The game shows each photo's author and licence in its
credits.

## Fixtures
`tests/fixtures/<sport>/` holds tiny hand-made files in this format for unit tests and for running pages before the
real data exists: open any page with `?data=fixtures`. `tests/fixtures/photos/index.json` has the same shape for the
photos, without images (the same licence rule applies).
