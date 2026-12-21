# Daily Games: sports and esports quiz mini-games (proposal)

Mini-games where you find **players, teams, athletes and pros** in different ways. Covers:
**NBA**, **football (soccer)** in the 5 major leagues (Premier League, LaLiga, Serie A, Bundesliga, Ligue 1),
the **Olympic Games** and **League of Legends esports**.

Style: the Hub's design system (**Pebble**, from `shared-style-lib`), so it looks like the rest of the family apps.

---

## 1. Core idea: one data graph, many games

Every game is a different view of the same data:

```
Player/Athlete/Pro ──played for (from, to, loan?)──▶ Team/Club/Org ──in──▶ League/Region/Country
       │                                                   │
       ├─ nationality, birth, position/role, height        ├─ city + coordinates, colours, founded
       ├─ honours (titles, MVP, Ballon d'Or, medals)       └─ conference / division / region
       └─ stats (per season)
```

If every sport is normalised to this schema (`entity`, `team`, `stint`, `honour`, `stat`), each game is written
**once** and works for all four sports through a small adapter. The adapter says which attributes exist (e.g. LoL
has `role` and `region`, the NBA has `conference` and `height`).

```ts
type Player = { id; sport: 'nba'|'football'|'olympics'|'lol'; name; aliases: string[];
                nationality: string[]; born?; position?; heightCm?;
                stints: { teamId; from: number; to?: number; loan?: boolean }[];
                honours: { kind: string; year: number; teamId? }[]; stats?: Record<string, number> };
type Team   = { id; sport; league; name; short; city; lat; lng; colours: [string, string];
                founded?; group?: string /* conference, region, country */ };
```

---

## 2. Your five formats, made to work for every sport

### A. Logic grid ("Where does each team go?") (screenshots 1 and 2)
Place N teams in a grid. Each tile gives a clue about where others are placed. The solution is unique.

| Sport | Grid | Example clues |
|---|---|---|
| NBA | 30 teams, 6×5 | "Texas teams are in row D", "Shaq's teams are all in this column" |
| Football | one league, 20 clubs, 4×5 | "London clubs touch each other", "Clubs Zidane managed are in the corners" |
| LoL | LCK+LPL+LEC teams, 4×5 | "Worlds winners are in column 1", "Faker's team is above a Chinese team" |
| Olympics | 20 host cities, 4×5 | "Summer hosts in Asia are in row B" |

- **Generation**: shuffle the teams → produce candidate clues from attributes (row/column/corner/adjacent/
  alphabetical/"above") → keep adding clues until a backtracking solver finds **exactly one** solution → drop
  redundant clues. It runs at build time, not in the browser.
- **UX**: drag tiles or tap a tile then a cell, pencil marks, "check" button (3 checks max), reveal hints.
- It is the hardest game. It was first made **weekly**; it is now **daily** like the others (same puzzle for everyone
  on the day, 64 puzzles per sport, one per day in order of the seeded pick).

### B. Career path on a map ("Who is it?") (screenshot 3, Zidane: Cannes → Bordeaux → Juventus → Real Madrid)
Stars on a map with arrows between clubs. You guess the player.

- Football: Europe map. NBA: US/Canada map (trades between franchises). LoL: world map (LCK → LPL → LEC…).
  Olympics: host cities where the athlete won medals.
- **Progressive reveal**: 6 guesses. Each miss reveals more: years → next club → nationality → position → initials.
- SVG map (Natural Earth, public domain) plus a projection (d3-geo, or a precomputed `x,y` per club in the data).
  Animated arrows with `stroke-dashoffset`.

### C. Cross grid ("Tic-tac-toe of players") (screenshot 4)
Rows × columns are criteria. Each cell needs a player who matches both. One guess per player, 9 or 25 cells.

| Sport | Row × column examples |
|---|---|
| Football | Nationality × club, club × club ("played for both"), club × trophy (UCL, Ballon d'Or) |
| NBA | Team × team, team × award (MVP, All-Star, #1 pick), team × college |
| LoL | Team × team, region × role, team × "Worlds winner" |
| Olympics | Country × sport, sport × Games edition, "gold medallist" × country |

- **Rarity score**: after you answer, show the % of players who gave the same answer (needs a backend, phase 3).
  Until then, score by how few answers were possible.
- Validation at build time: every cell needs **≥ 3 valid answers**, otherwise pick other criteria.
- Tic-tac-toe mode for 2 players on one device (3×3, take turns, claim cells).

### D. League picker (screenshot 5)
In the main navigation it is the **category selector**: pick a sport or league, and every game filters to it.
As a quick game, **"Which league?"**: a player or club is shown, you choose from 4 league cards, 10 rounds,
against the clock.

### E. Fill the list (screenshot 6)
Timed recall, like Sporcle: one text field, and every correct answer fills its row.

| Sport | Lists |
|---|---|
| NBA | Champions by year (runner-up shown), Finals MVPs, #1 draft picks, scoring leaders |
| Football | Champions League winners, Ballon d'Or, each league's champions, top scorers, World Cup finals |
| LoL | Worlds winners (runner-up shown), MSI winners, Worlds Finals MVPs, LCK/LEC champions |
| Olympics | Host cities by year, 100 m gold medallists, medal-table leaders by Games |

- One answer can fill several rows (typing "Lakers" fills every Lakers year). Accepts aliases, ignores accents.
- Timer, "give up" reveals the rest in red.

---

## 3. New game suggestions

| # | Game | How you find the player/team | Sports |
|---|---|---|---|
| 1 | **Mystery player** (Wordle-like) | Guess any player. Each attribute turns green, yellow or grey with ↑/↓ arrows: team, league, nationality, position, age, height, number | all |
| 2 | **Stat line** | A table of season stats without a name. Each wrong guess reveals the next column: team, then year | NBA, football, LoL |
| 3 | **Lineup** | Fill a famous line-up on a pitch or court: 2005 Liverpool UCL final XI, the 1996 Bulls starting five, T1 at Worlds 2023 | football, NBA, LoL |
| 4 | **Connections** | 16 names in 4 hidden groups: "played for Barça and PSG", "Olympic gold in 2008" | all, can mix sports |
| 5 | **Teammate chain** | Link player A to player B through shared teammates in as few steps as possible (Messi → … → Ronaldo) | all (needs roster data) |
| 6 | **Higher or lower** | Two players: who has more career points / goals / medals / Worlds titles? Streak game | all |
| 7 | **Timeline** | Put 6 cards in order: debuts, transfer dates, Games editions, Worlds years | all |
| 8 | **5 clues** | Clues from hard to easy. The earlier you answer, the more points | all |
| 9 | **Top 10** | Name the top 10 all-time scorers, assisters or medallists. Wrong answers cost a life | all |
| 10 | **Draft recall** (LoL) | A famous Worlds final draft with one champion hidden: guess the pick | LoL |
| 11 | **Signature champion** (LoL) | A pro's 3 most-played champions are shown: who is the pro? | LoL |
| 12 | **Medal table** (Olympics) | The medal breakdown by sport is shown: guess the country and the Games | Olympics |
| 13 | **Scoreline** | A famous match is shown: guess the final score (points for being close) | football, NBA |

**MVP order**: Mystery player → Cross grid → Fill the list → Career map. Those four cover "find the
player" with attributes, with criteria, from memory, and from a career.

---

## 4. Daily, practice and sharing

- **Daily**: the same puzzle for everyone, chosen from a seed built from the date (`mulberry32(hash('2026-12-18:mystery:nba'))`)
  or read from a pre-generated `puzzles/2026-12-18.json`. Resets at midnight UTC.
- **Practice**: unlimited random puzzles, not counted in streaks.
- **Share**: emoji result copied to the clipboard (`🟩🟨⬛`, grid fill), with no spoilers.
- **Stats**: in `localStorage` (played, wins, streak, guess distribution). Later they sync through the Hub sign-in (§7).

---

## 5. Data sources

| Sport | Source | Notes |
|---|---|---|
| Football | **Wikidata SPARQL** (`P54` team with start/end dates, `P27` nationality, `P413` position) | Free, CC0. Best for careers and history |
| | football-data.org (free tier: PL, PD, SA, BL1, FL1, UCL) | Current squads and results. Needs an API key |
| | openfootball (GitHub) | Public-domain fixtures and results |
| NBA | Wikidata, the `nba_api` Python package (stats.nba.com, unofficial), balldontlie API (free tier, key) | Champions and awards lists are small enough to write by hand |
| Olympics | Wikidata; Kaggle "120 years of Olympic history" plus the Paris 2024 datasets | Olympedia has no API: do not scrape it |
| LoL | **Leaguepedia** Cargo API (`lol.fandom.com`, tables `Players`, `Tournaments`, `ScoreboardPlayers`) | CC BY-SA: credit it in the footer |
| | Riot **Data Dragon** (champion names and icons) | Allowed under Riot's fan-project policy |
| Maps | Natural Earth (public domain) | Simplified Europe, US and world SVGs |

Avoid scraping Transfermarkt or Basketball-Reference: their terms forbid it.

**Images and logos**: club crests, league logos and player photos are trademarks or copyrighted. Use **team
monograms** instead (`.badge` with the club's two colours and a short name, e.g. "BVB", "CHE") and flags from
`flag-icons` (MIT). For LoL, Data Dragon champion icons are fine.

**Pipeline**: `scripts/data/*.mjs` (Node) fetch → normalise into the schema of §1 → `data/<sport>/{players,teams}.json`
→ `scripts/puzzles.mjs` generates and **validates** the next 60 days of puzzles (unique solution, ≥ 3 answers
per cell, no repeat within 30 days). A weekly GitHub Action regenerates and commits them. The site stays fully
static.

---

## 6. Front end: same stack and style as the Hub

Same choices as the Hub: **static HTML + ES modules, no framework, no build step**, GitHub Pages, strict CSP
(no inline styles), vendored Pebble (`npm run vendor` from `shared-style-lib`), Nunito fonts, light/dark themes,
en/fr/de.

```
daily-games/
  index.html                 home: sport chips + today's games
  play/<game>/index.html     one page per game
  src/
    engine/  seed.js  storage.js  share.js  timer.js  i18n.js
    ui/      game-shell.js  player-search.js  result-sheet.js  team-badge.js
    games/   mystery.js  cross-grid.js  fill-list.js  career-map.js  logic-grid.js …
    sports/  nba.js  football.js  olympics.js  lol.js   ← adapters: attributes, labels, comparisons
  data/      <sport>/players.json  teams.json  lists/*.json
  puzzles/   2026-12-18.json …
  styles/    games.css          (Hub primitives copied: .card .btn .chip .badge .tag .sheet .toast + game parts)
  vendor/    pebble/  fonts/
```

### Screens (Pebble look)
```
[■] Daily Games                                   [EN ▾] [☾] (TD ▾)
────────────────────────────────────────────────────────────────────
Today · 18 December                         🔥 12-day streak
(All) (NBA) (Football) (Olympics) (LoL)         ← .chip, aria-pressed

┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
│[?] Mystery player │ │[#] Cross grid     │ │[≡] Fill the list  │   ← .card.project
│    NBA · daily    │ │    Football       │ │    LoL Worlds     │
│  (✓ Solved 4/8)   │ │  (Not played)     │ │  (12/14 found)    │   ← .badge--ok / --neutral
│ [▶ Play]          │ │ [▶ Play]          │ │ [▶ Play]          │
└──────────────────┘ └──────────────────┘ └──────────────────┘
```

### Game-specific components (built from Pebble tokens)
| Component | Look |
|---|---|
| Board cell, empty | `box-shadow: var(--pb-inset)` (sunken), `--pb-r1` radius |
| Board cell, filled | `var(--pb-raise-sm)` (raised), short "pop" animation |
| Correct / close / wrong | `--pb-ok` / `--pb-warn` / `--pb-bad`, **always with an icon** (✓ ~ ✗), as the Hub spec requires |
| Coordinates (A1, B2…) | `.tag` with `--pb-accent-soft` |
| Player search | `.input` (sunken) + `.pb-menu` list of suggestions, matching ignores accents and uses aliases |
| Team monogram | 40 px rounded tile, background/text = the club's two colours, Nunito 800 |
| Result | `dialog.sheet`: score, guess distribution bars, "Copy result", next puzzle countdown |
| Sport tint | `[data-sport="nba"]` changes only the `.tag` and icon colour (orange / green / gold / blue). `--pb-accent` stays the same everywhere, so contrast stays checked |

Mobile first: boards scroll horizontally above 5 columns, tap-to-place as well as drag, 44 px touch targets.
`prefers-reduced-motion` is respected.

---

## 7. Hub integration

1. **Phase 1**: add to the Hub's `apps.json` as a public project:
   `{ "id": "daily", "name": "Daily Games", "kind": "game", "icon": "trophy", "repo": "daily-games", "url": "https://tdouillard.github.io/daily-games/" }`.
   Stats stay in `localStorage`.
2. **Phase 3, optional**: make it an app (`kind: "app"`) with the Hub kit (`<hub-profile-menu>`, PKCE sign-in) to sync
   streaks between devices and between family members, with a **family leaderboard** and the
   **rarity %** for Cross grid. Supabase tables: `game_results(user_id, game, sport, date, score, payload)`.

---

## 8. Phases

| Phase | Content |
|---|---|
| 0 | Shell: home, sport chips, Pebble vendored, i18n, seed, storage, share, result sheet |
| 1 | Data: football (5 leagues, players since ~1995) + NBA from Wikidata; validation scripts |
| 2 | **Mystery player** + **Fill the list** (NBA + football) |
| 3 | **Cross grid** + **Career map** (Europe and US maps) |
| 4 | LoL (Leaguepedia) + Olympics data; LoL games (draft recall, signature champion) and the Olympics medal table |
| 5 | **Logic grid** (weekly) with the clue generator and solver; Connections; Teammate chain |
| 6 | Hub sign-in, synced stats, family leaderboard, rarity % |

## 9. Decisions (2026-12-18)
- **No sign-in, public.** Stats and streaks stay in `localStorage`; the Hub lists it as a public `game` project.
  Phase 6 (sync, leaderboard, rarity % from other players) is dropped; Cross grid rarity is computed from `fame`.
- **Every era, from the start of each sport**: NBA 1946–47, each football league's first season, Olympics 1896
  (Summer and Winter), LoL 2011.
- **Daily + practice mode** for every game (the Logic grid is weekly + practice).
- Languages en/fr/de, as in the Hub.

Implementation contract: `docs/DATA.md` (data format) and `docs/GAME-API.md` (how a game plugs into the shell).
