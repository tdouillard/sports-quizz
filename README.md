# Daily Games: sports and esports quiz mini-games

[![Hub](https://img.shields.io/badge/listed%20on-Hub-5b6cff)](https://hub.tdouillard.fr/)

Daily and practice quiz games about the **NBA**, **football** (Premier League, LaLiga, Serie A, Bundesliga, Ligue 1),
the **Olympic Games** and **League of Legends esports**, every era from the start of each sport.
Static site (HTML, CSS, ES modules; no build step, no framework) on GitHub Pages, in the style of the Hub (Pebble).
No sign-in: stats and streaks stay in the browser.

| Game | How you find the player or team |
|---|---|
| Mystery player | Wordle-like: each guess shows which details match (team, position, height, nationality…) |
| Cross grid | 3×3 grid: a player who fits both the row and the column (2-player mode in practice) |
| Fill the list | Timed recall: champions, winners, hosts… |
| Career map | Stars and arrows of a career on a map |
| Logic grid (weekly) | Place every team in the grid; each tile is a clue |
| Which one? | 10 quick rounds: league, conference, country, region |
| Higher or lower | Who has more titles, medals, Worlds appearances… |
| Connections | 16 names, 4 hidden groups |

## Run it

```sh
npm start            # http://localhost:3030  (add ?data=fixtures to use the tiny test data)
npm test             # unit tests (node --test)
npm run check:data   # validates data/<sport>/ against docs/DATA.md
```

## Data

Built by `scripts/data/<sport>/` from open sources (see each README there) and committed in `data/`:
Wikidata (CC0), Wikipedia (CC BY-SA), Leaguepedia (CC BY-SA 3.0), Riot Data Dragon (champion names).
Derived data from Wikipedia and Leaguepedia stays under CC BY-SA. No club crests, league logos or player photos
(trademarks): teams are shown as colour monograms, countries with flags from
[flag-icons](https://github.com/lipis/flag-icons) (MIT, `vendor/flags/`). Maps: Natural Earth (public domain).
Not affiliated with any league, club, the IOC or Riot Games.

Rebuild: `npm run maps`, `npm run puzzles` (logic grid pools), `npm run pages` (HTML pages from `src/registry.js`).

## Docs

- [`PLAN.md`](PLAN.md): the game ideas and decisions
- [`docs/DATA.md`](docs/DATA.md): data format
- [`docs/GAME-API.md`](docs/GAME-API.md): how a game plugs into the shell
