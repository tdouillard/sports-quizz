# Photo memory data

Builds the pictures of the *Photo memory* game: `data/photos/index.json` and
`data/photos/img/<id>.webp` (400 x 400 WebP, one per entry). Only copyright-free pictures are used.

## Files

- `list.js`: the hand-picked list. One entry per picture: `id`, `cat` (`venue`, `athlete`, `action`,
  `equipment`, `place`), `name` in en/fr/de, and `file` (exact Wikimedia Commons file name) or `wikidata`
  (Q-id, its P18 image is used). Optional `gravity` (`north`, `center`, ...) sets the crop anchor.
- `build.js`: reads `list.js`, checks every picture on Commons, downloads it and converts it.
- `verify.js`: checks the output (see below).
- `.cache/` (git-ignored): raw downloads, API answers, and conversion stamps. Reruns use it.

## Run

```sh
node scripts/data/photos/build.js   # needs network and ImageMagick (`convert`)
node scripts/data/photos/verify.js  # exits 1 on any failure
```

`build.js` makes one request at a time, at least 1.5 s apart, and honours `Retry-After` on
429/503 (up to 6 tries). The User-Agent is `image-collector/1.0`. It writes nothing when a
picture is rejected: the error lists the file and the reason, fix `list.js` and rerun.
Images that are no longer in the list are deleted from `data/photos/img/`.

Conversion (`convert`, through `execFile` with an argument array): auto-orient, flatten on white,
resize to `400x400^`, crop 400 x 400 at `gravity`, strip metadata, WebP quality 75.

## Sources

All pictures come from Wikimedia Commons (https://commons.wikimedia.org). Each entry records its
author (Commons `Artist`, else `Credit`, HTML stripped; `Unknown` when none), its licence and its
file page (`credit.source`). The sources are: US federal and military photos (US Navy, Army,
Air Force, Mint, White House), Library of Congress and Bain / National Photo Company prints,
pre-1930 publications, the Dutch National Archives (Anefo, Nationaal Archief, CC0) and a few
CC0 uploads by their authors.

## Licence policy

Only **public domain** and **CC0** are accepted (`LicenseShortName` in the file's extmetadata):
`Public domain`, `PD-*`, `Public Domain Mark`, `CC0`. Everything else is rejected, including
CC BY, CC BY-SA, GFDL, fair use and any NC or ND licence. A file is also rejected when:

- it is marked `Copyrighted: True` and is not CC0;
- it has any `Restrictions` text (checked by hand, see below).

`credit.licenceUrl` is the CC0 deed for CC0, and `null` for public domain.

## Adding a picture

1. Find the file on Commons (`https://commons.wikimedia.org/wiki/File:...`) and check its licence
   there. Prefer public domain or CC0 files that are clearly one subject.
2. Add an entry to `list.js` with a new unique slug `id`, its `cat`, `name` in en/fr/de,
   and `file` (no `File:` prefix needed).
3. Run `build.js`, then `verify.js`. Look at the picture (contact sheet) before committing.
4. Commit the regenerated `data/photos/` and `sw.js` (see AGENTS.md).

## Rules for the picks

- Subjects must be recognisable and clearly distinct from each other (no two near-identical
  aerial stadiums, no duplicate files).
- Athletes are adults and really are athletes or coaches. No injury, blood, weapons aimed at
  people, swimwear glamour, political scenes, club crests, league logos, Olympic rings or brand logos.
- Trophies and cars: only designs that are themselves public domain (historic trophies).
