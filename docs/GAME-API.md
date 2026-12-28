# Writing a game

Static site, **no framework, no build step, no npm dependency at runtime**: plain ES modules served by GitHub Pages.
Style is the Hub's design system **Pebble** (soft neumorphism, tokens `--pb-*` from `vendor/pebble/tokens.css`).

## Files a game owns (and only these)
| Path | Content |
|---|---|
| `src/games/<id>/main.js` | entry: `bootGame({ id, render })` |
| `src/games/<id>/logic.js` | **pure** logic (no DOM, no fetch): puzzle generation from data + rng, answer checking, scoring, share text. Importable in Node |
| `src/games/<id>/*.js` | anything else (views, adapters per sport) |
| `styles/<id>.css` | the game's styles (already linked by `play/<id>/index.html`) |
| `tests/<id>.test.js` | `node --test` unit tests of `logic.js` (use `tests/fixtures/` or fixtures in `tests/fixtures/<id>/`) |
| `scripts/puzzles/<id>.js` | optional build-time generator (e.g. logic grid) writing `puzzles/<id>/…json` |

Do **not** edit shared files (`src/engine/*`, `src/ui/*`, `src/registry.js`, `styles/games.css`, `docs/*`, `data/*`,
other games). If you need a shared change, write it in your final report instead.

## Shared modules
```js
import { bootGame } from '../../ui/shell.js';          // page shell + lifecycle
import { el, setVars } from '../../ui/dom.js';          // el('div', { class, onclick, … }, ...children)
import { createSearch } from '../../ui/search.js';      // name autocomplete (accent-insensitive)
import { teamBadge, flag, countryName } from '../../ui/badge.js';  // team monogram, flag emoji, country names
import { toast } from '../../ui/toast.js';
import { copyText } from '../../ui/result.js';
import { t, tx, addStrings, getLang } from '../../engine/i18n.js';  // en/fr/de strings; tx({en,fr,de})
import { loadSport, loadLists, loadJSON, loadOptional } from '../../engine/data.js';
import { pick, shuffle, weightedPick, mulberry32, hashString } from '../../engine/seed.js';
import { norm, matchesAny, searchItems } from '../../engine/text.js';
import { loadProgress, saveProgress } from '../../engine/storage.js';
```

## Lifecycle
```js
bootGame({
  id: 'mystery',
  async render(ctx) {
    // ctx.root (empty <section>), ctx.sport ('nba'|'football'|'olympics'|'lol', or 'all' for an all-sports game),
    // ctx.mode ('daily'|'practice'),
    // ctx.rng (seeded: same puzzle for everyone today in daily mode), ctx.dateKey ('2026-12-18' or '2026-W51'),
    // ctx.puzzleNo (for share texts), ctx.seed
    const data = await loadSport(ctx.sport);
    const puzzle = makePuzzle(data, ctx.rng);              // from logic.js
    // daily: restore progress so a reload keeps the game
    const saved = ctx.mode === 'daily' ? loadProgress('mystery', ctx.sport, ctx.dateKey) : null;
    // … build DOM into ctx.root with el() …
    // on every move (daily): saveProgress('mystery', ctx.sport, ctx.dateKey, state)
    // at the end:
    ctx.finish({ won: true, score: 4, numeric: 4, higherIsBetter: false, answer: 'LeBron James',
                 summary: el('div', …), shareText: `Daily Games · Mystery player NBA #${ctx.puzzleNo} 4/8\n🟩🟨⬛…` });
    // when restoring an already finished daily: ctx.showFinished(sameResultObject)
    return () => { /* cleanup: timers, listeners on window */ };
  },
});
```
`ctx.finish` records stats (daily only) and opens the result dialog with share / new practice puzzle. The shell
handles sport chips, the Daily/Practice switch, the header, errors and loading.

A game with a clock stops it while the "What's new" panel is open: `pauseWithPanel({ root: ctx.root, onPause, onResume })`
from `src/ui/panel-pause.js`, and `stop()` in the cleanup. It also hides the board, so a pause gives no time to study it.

## All-sports games
A game that belongs to no sport declares `sports: ['all']` in `src/registry.js` (`isAllSports(game)` tells). The shell then:
- runs it with `ctx.sport === 'all'`, and shows no sport chips;
- never reads or changes the player's preferred sport (`dg.pref.sport`), and leaves `sport` out of the URL
  (`play/<id>/` or `play/<id>/?mode=practice`);
- keeps stats and progress under the sport key `all` (`dg.stats.<id>.all`, `dg.progress.<id>.all.<date>`).

On the home page it is one card in its own section ("All sports"), below the sport's games, under every sport tab with
the same status. It does not count in the sport tabs' rings or in the hero. Its preview (`gameArt`) ignores the sport.
Its colour is the neutral `[data-sport="all"]` palette in `styles/home-art.css`.

## Rules
- **CSP**: no inline `<style>`/`style=""`/inline scripts/`innerHTML` with user data. Dynamic values (colours,
  positions) → `setVars(node, { '--x': '12px' })` and use `var(--x)` in CSS.
- **Pebble look**: surfaces = page colour; depth only from `--pb-raise`, `--pb-raise-sm`, `--pb-inset`, `--pb-inset-sm`.
  Radii `--pb-r1` (14 px, controls/cells), `--pb-r2` (cards), `--pb-r3` (dialogs), `--pb-r-pill`. Spacing `--pb-s1…s7`.
  Fonts `--pb-font-display` (Nunito 800, titles) and `--pb-font`. Colours `--pb-text`, `--pb-mute`, `--pb-accent`,
  `--pb-ok`, `--pb-warn`, `--pb-bad`/`--pb-bad-text`, `--pb-line`. Sport tint `var(--sport-tint)` for icons/tags only.
  Reuse classes from `styles/games.css`: `.card .panel .btn .btn--primary .btn--sm .btn--ghost .chip .badge(--ok|--warn|--bad|--neutral)
  .tag .hint .notice .cell(--filled|--ok|--warn|--bad) .monogram .counter .toolbar .input`. Light and dark themes must both work.
- **Status is never colour only**: correct / close / wrong always come with an icon (`data-icon="check"|"x"|"up"|"down"`)
  or text. Icons: `<span data-icon="name">` (painted after render; names in `src/icons.js`).
- **i18n**: every UI string through `addStrings({ en, fr, de })` + `t()`; prefix your keys with the game id (`mystery.hint`).
- **Mobile first**: works at 360 px wide, touch targets ≥ 44 px, keyboard usable, `aria-live` for feedback.
- **No crests or logos anywhere** (trademarks): teams are `teamBadge(team)` monograms; countries are `flag(code)` + name.
  **Photos only in Photo memory**, public domain or CC0 pictures from Wikimedia Commons, with the credit shown in the game.
- **Determinism**: puzzle generation uses only `ctx.rng` (never `Math.random`) so the daily puzzle is the same for everyone.
- **Daily answers** come from famous entries (`fame ≥ 70`, fall back to ≥ 50 if too few); practice may go lower.
- All four sports must work; when a sport lacks a field, the adapter simply skips that attribute/criterion.
- Data shape: `docs/DATA.md`. During development use `?data=fixtures` (tiny NBA + football fixtures in `tests/fixtures/`).
- Run locally: `npm start` → http://localhost:3030/play/<id>/?data=fixtures . Tests: `node --test tests/`.
