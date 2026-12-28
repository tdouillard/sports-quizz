# Contributing

## Workflow
1. Branch from `dev` (the default branch, also published by GitHub Pages): `feat/<topic>`, `fix/<topic>` or `docs/<topic>`.
2. Keep one topic per PR.
3. Before pushing:
   - `npm test` passes, and `npm run coverage` does not show a drop;
   - `npm run check:data` passes if you touched `data/`;
   - a change players can notice has its version (see [Versions](#versions));
   - `npm run sw` was run last and `sw.js` is committed (any change to the site's files; `npm test` checks it);
   - regenerated files are committed (`npm run pages` after editing `src/registry.js`,
     `npm run puzzles` after changing the logic grid generator or the data).
4. Commits follow [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `chore:`, `test:`.
5. Open a PR with a short description, and a screenshot for UI changes (refresh `screenshots/` if the main pages changed).

## Versions
One version per change that players can notice, in the same PR; documentation, CI and internal changes have none.
1. Add the version at the top of `CHANGELOG.md`: a feature bumps the minor version (`### Minor Changes`), a fix bumps the
   patch version (`### Patch Changes`). Write what changes for the player, not the code.
   Translate the same entry into `CHANGELOG.fr.md` and `CHANGELOG.de.md` in the same PR: the same version, date and sections,
   and the same number of items in each section.
2. Set the same version in `package.json`.
3. Run `npm run pages` (writes `src/version.js`, shown at the bottom of the settings menu), then `npm run sw`.

`npm test` fails when these do not match. If another PR took the number first, take the next one.

## Adding a game
Follow [docs/GAME-API.md](docs/GAME-API.md): a game owns `src/games/<id>/`, `styles/<id>.css`, `tests/<id>.test.js`
and optionally `scripts/puzzles/<id>.js`. Keep the logic in a pure `logic.js` so it can be tested in Node.
Shared changes (`src/engine/`, `src/ui/`, `src/registry.js`, `styles/games.css`) go in their own PR.

## Data
The format is in [docs/DATA.md](docs/DATA.md). Data comes only from open sources (Wikidata, Wikipedia, Leaguepedia,
Riot Data Dragon, Natural Earth); keep the attribution and licence notes in the README. No crests, logos or player photos.

## Dependencies
The site has no runtime dependency and no build step; keep it that way. A dev dependency needs a reason in the PR.
