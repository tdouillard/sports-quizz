/* Writes index.html and play/<game>/index.html from one template, so every page has the same head and CSP.
   Run `npm run pages` after adding a game to src/registry.js. A game's own stylesheet is styles/<game>.css. */
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES } from '../src/registry.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'";

const page = ({ base, title, styles, script }) => `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${title}</title>
<script src="${base}src/theme-boot.js"></script>
<link rel="stylesheet" href="${base}vendor/pebble/tokens.css">
<link rel="stylesheet" href="${base}styles/fonts.css">
<link rel="stylesheet" href="${base}styles/games.css">
${styles.map((s) => `<link rel="stylesheet" href="${base}styles/${s}">`).join('\n')}
<script type="module" src="${base}${script}"></script>
</head>
<body>
<noscript>This site needs JavaScript.</noscript>
</body>
</html>
`;

writeFileSync(join(ROOT, 'index.html'), page({ base: '', title: 'Daily Games', styles: ['home.css', 'home-art.css'], script: 'src/home.js' }));
for (const g of GAMES) {
  const dir = join(ROOT, 'play', g.id);
  mkdirSync(dir, { recursive: true });
  const css = `${g.id}.css`;
  if (!existsSync(join(ROOT, 'styles', css))) writeFileSync(join(ROOT, 'styles', css), `/* ${g.id} styles */\n`);
  writeFileSync(join(dir, 'index.html'), page({ base: '../../', title: `${g.name.en} · Daily Games`, styles: ['home-art.css', css], script: `src/games/${g.id}/main.js` }));
}
console.log(`index.html + ${GAMES.length} game pages written`);
