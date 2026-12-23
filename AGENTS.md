# AGENTS.md

## Commands
- Install: `npm install` (there are no dependencies; don't commit the empty `package-lock.json` it creates)
- Run: `npm start` (port 3030, override with `PORT`; `?data=fixtures` uses the test data)
- Test: `npm test` (must pass before every commit); coverage: `npm run coverage` (writes `lcov.info`); CI runs `npm run test:ci` (also writes `junit.xml` for the Hub test badges)
- Data validation: `npm run check:data`
- Generators: `npm run pages`, `npm run sw` (after `pages`: writes the offline worker's file list), `npm run puzzles`, `npm run maps` (outputs are committed)
- Lint / format: none configured

## Stack and layout
- Static site served by GitHub Pages from the `dev` branch: HTML, CSS, plain ES modules. No framework, no build step,
  no runtime dependency. Style: Pebble tokens in `vendor/pebble/`.
- `src/engine/` and `src/ui/` are shared; each game lives in `src/games/<id>/` with a pure, Node-importable `logic.js`.
- How a game plugs in: `docs/GAME-API.md`. Data format: `docs/DATA.md`. Design notes: `PLAN.md`.
- `vendor/hub-kit/` is copied from the Hub's kit by `npm run vendor`: don't edit it by hand. Offline mode: `src/pwa.js` and `scripts/sw-template.js`.
- `index.html`, `play/*/index.html` and `manifest.webmanifest` are generated from `src/registry.js` by `npm run pages`: don't edit them by hand.

## Conventions
- Default branch is `dev`: branch from `dev`, open PRs into `dev` (there is no `main`).
- Conventional Commits, one topic per PR.
- No new dependency without a reason in the PR.
- Tests are `node --test` files in `tests/`, using fixtures from `tests/fixtures/`.
- Raw downloads go to `scripts/**/.cache/` (git-ignored), never to `data/`.

## Don't
- Don't remove the Hub badge from the README: it lists the repo on the Hub.
- Don't commit secrets.
- Don't add club crests, league logos or player photos (trademarks).
- Don't delete `CNAME` or `.nojekyll` (GitHub Pages).

## Verification
- After any change to the site's files (src, styles, data, vendor, pages): `npm run sw` and commit `sw.js`, or installed apps never get it.
- After a UI change: refresh `screenshots/`.
- After a data change: `npm run check:data`.
