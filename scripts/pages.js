/* Writes index.html and play/<game>/index.html from one template, so every page has the same head and CSP.
   Run `npm run pages` after adding a game to src/registry.js. A game's own stylesheet is styles/<game>.css. */
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES } from '../src/registry.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self' https://stats.tdouillard.fr; font-src 'self'; connect-src 'self' https://mjmgvomutmbvrkipszlv.supabase.co; object-src 'none'; base-uri 'self'; form-action 'none'";
const SITE = 'https://sports-quizz.tdouillard.fr';
const DESCRIPTION = 'Daily sports and esports quiz mini-games: NBA, football, Olympics and LoL Esports. A new puzzle every day.';
const IMAGE = `${SITE}/assets/og-image.png`;

/* Link previews (Open Graph, Twitter/X) need absolute URLs; scrapers do not run the page's JavaScript. */
const page = ({ base, title, path, styles, script }) => `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${title}</title>
<meta name="description" content="${DESCRIPTION}">
<meta name="theme-color" content="#3554d6">
<link rel="canonical" href="${SITE}${path}">
<link rel="icon" href="${base}assets/icon.svg" type="image/svg+xml">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Daily Games">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${DESCRIPTION}">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:image" content="${IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Daily Games: daily sports and esports quizzes">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${DESCRIPTION}">
<meta name="twitter:image" content="${IMAGE}">
<script src="${base}vendor/hub-kit/theme-boot.js"></script>
<link rel="stylesheet" href="${base}vendor/pebble/tokens.css">
<link rel="stylesheet" href="${base}styles/fonts.css">
<link rel="stylesheet" href="${base}styles/games.css">
${styles.map((s) => `<link rel="stylesheet" href="${base}styles/${s}">`).join('\n')}
<script type="module" src="${base}${script}"></script>
<script src="https://stats.tdouillard.fr/s.js" data-site="daily" defer></script>
</head>
<body>
<noscript>This site needs JavaScript.</noscript>
</body>
</html>
`;

writeFileSync(join(ROOT, 'index.html'), page({ base: '', title: 'Daily Games', path: '/', styles: ['home.css', 'home-art.css'], script: 'src/home.js' }));
for (const g of GAMES) {
  const dir = join(ROOT, 'play', g.id);
  mkdirSync(dir, { recursive: true });
  const css = `${g.id}.css`;
  if (!existsSync(join(ROOT, 'styles', css))) writeFileSync(join(ROOT, 'styles', css), `/* ${g.id} styles */\n`);
  writeFileSync(join(dir, 'index.html'), page({ base: '../../', title: `${g.name.en} · Daily Games`, path: `/play/${g.id}/`, styles: ['home-art.css', css], script: `src/games/${g.id}/main.js` }));
}
console.log(`index.html + ${GAMES.length} game pages written`);
