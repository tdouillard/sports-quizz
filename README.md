# Daily Games

[![Hub](https://img.shields.io/badge/listed%20on-Hub-5b6cff)](https://tdouillard.github.io/hub/)
[![tests](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Ftdouillard%2Fsports-quizz%2Fbadges%2Ftests.json)](https://github.com/tdouillard/sports-quizz/actions/workflows/ci.yml)
[![coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Ftdouillard%2Fsports-quizz%2Fbadges%2Fcoverage.json)](https://github.com/tdouillard/sports-quizz/actions/workflows/ci.yml)
[![CI](https://github.com/tdouillard/sports-quizz/actions/workflows/ci.yml/badge.svg)](https://github.com/tdouillard/sports-quizz/actions/workflows/ci.yml)

<!-- hub: kind=game icon=trophy en="Daily sports and esports quiz mini-games" fr="Mini-jeux quiz quotidiens sur le sport et l’esport" de="Tägliche Quiz-Minispiele zu Sport und E-Sport" -->

Daily and practice quiz mini-games about the **NBA**, **football** (Premier League, LaLiga, Serie A, Bundesliga, Ligue 1),
the **Olympic Games** and **League of Legends esports**, from the start of each sport, for sports fans who like a quick daily puzzle.
No sign-in: stats and streaks stay in the browser.

**Live:** https://sports-quizz.tdouillard.fr/

## Screenshots

| Home | Mystery player | Cross grid |
|---|---|---|
| ![Home](screenshots/home.png) | ![Mystery player](screenshots/mystery.png) | ![Cross grid](screenshots/cross-grid.png) |
| Career map | Logic grid | Which one? |
| ![Career map](screenshots/career-map.png) | ![Logic grid](screenshots/logic-grid.png) | ![Which one?](screenshots/league-pick.png) |
| Photo memory | | |
| ![Photo memory](screenshots/photo-memory.png) | | |

## Features

- 9 games: 8 playable for each of the 4 sports, and Photo memory for all sports (one card below the sport games):

  | Game | How you find the player or team |
  |---|---|
  | Mystery player | Wordle-like: each guess shows which details match (team, position, height, nationality…) |
  | Cross grid | 3×3 grid: a player who fits both the row and the column (2-player mode in practice) |
  | Fill the list | Timed recall: champions, winners, hosts… |
  | Career map | Stars and arrows of a career on a map |
  | Logic grid | Place every team in the grid; each tile is a clue |
  | Which one? | 10 quick rounds: league, conference, country, region |
  | Higher or lower | Who has more titles, medals, Worlds appearances… |
  | Connections | 16 names, 4 hidden groups |

  Photo memory is not tied to a sport: memorise the order of pictures (60 seconds), then rebuild it (90 seconds).
  Twenty rounds, one mistake ends the run.

- Daily mode (same puzzle for everyone today) and unlimited practice mode.
- English, French and German; light and dark themes (settings menu, shared with the Hub and its apps).
- Installable as an app, with an **offline mode**: every game works without internet. It turns on when you install the app,
  and can be switched on or off in the settings menu (about 14 MB on the device, plus about 4 MB of Photo memory pictures).
- Static site (HTML, CSS, ES modules): no build step, no framework, no runtime dependency, served by GitHub Pages
  in the Hub's style (Pebble).

## Getting started

### Prerequisites

- Node 22+ (only for the local server, tests and build scripts; the site itself has no dependency)

### Setup

```sh
git clone https://github.com/tdouillard/sports-quizz.git
cd sports-quizz
npm install
```

### Run

```sh
npm start            # http://localhost:3030  (add ?data=fixtures to use the tiny test data)
```

The port can be changed with `PORT`, e.g. `PORT=8080 npm start`.

### Test

```sh
npm test             # unit tests (node --test)
npm run coverage     # same tests with coverage, writes lcov.info
npm run check:data   # validates data/<sport>/ against docs/DATA.md
```

### Try the offline mode locally

The service worker is off on localhost unless asked: open http://localhost:3030/?sw=1, then turn on *Offline mode* in the
settings menu.

### Rebuild generated files

After any change to the site's files, run `npm run sw` and commit `sw.js`: it lists every offline file with its hash, and
installed apps only update when it changes (`npm test` fails if it is out of date).

The generated files are committed; rebuild them after changing their sources:

```sh
npm run pages        # index.html and play/<game>/index.html from src/registry.js, src/version.js from package.json
npm run puzzles      # logic grid pools: puzzles/logic-grid/<sport>.json (deterministic)
npm run maps         # career map outlines: maps/<region>.json (downloads Natural Earth once)
```

The datasets in `data/` are built by `scripts/data/<sport>/` (network downloads, slow): see the README in each folder.

## Data

Built from open sources and committed in `data/`: Wikidata (CC0), Wikipedia (CC BY-SA), Leaguepedia (CC BY-SA 3.0),
Riot Data Dragon (champion names). Derived data from Wikipedia and Leaguepedia stays under CC BY-SA. No club crests or
league logos anywhere (trademarks): teams are shown as colour monograms, countries with flags from
[flag-icons](https://github.com/lipis/flag-icons) (MIT, `vendor/flags/`). Photo memory uses only public domain or CC0
pictures from Wikimedia Commons, with their author and licence credited in the game. Maps: Natural Earth (public domain).
Not affiliated with any league, club, the IOC or Riot Games.

## Project structure

```
index.html, play/   generated pages (npm run pages)
src/engine/         data loading, seeded RNG, i18n, text matching, storage
src/ui/             page shell, search, badges, toasts
src/games/<id>/     one folder per game (logic.js is pure and tested)
src/registry.js     list of games
styles/             shared and per-game CSS
data/<sport>/       teams, players, lists (docs/DATA.md)
puzzles/, maps/     generated logic grids and map outlines
scripts/            local server, page/puzzle/map generators, data pipelines
tests/              node --test unit tests and fixtures
vendor/             Pebble tokens, fonts, flags
```

Docs: [CHANGELOG.md](CHANGELOG.md) (versions), [PLAN.md](PLAN.md) (game ideas and decisions), [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md) (how it all fits: data, puzzles, storage),
[docs/DATA.md](docs/DATA.md) (data format),
[docs/GAME-API.md](docs/GAME-API.md) (how a game plugs into the shell).

## Contributing

1. Create a branch: `feat/<topic>` or `fix/<topic>`.
2. `npm test` passes and coverage does not drop.
3. Commits follow Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`).
4. Open a PR with a short description, and a screenshot for UI changes.

Details in [CONTRIBUTING.md](CONTRIBUTING.md). Coding agents: see [AGENTS.md](AGENTS.md).

## License

`package.json` declares MIT, but the repo has no LICENSE file yet. Data derived from Wikipedia and Leaguepedia is
CC BY-SA; flags are MIT (`vendor/flags/LICENSE`).
