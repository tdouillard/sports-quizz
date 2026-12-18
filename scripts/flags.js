/* Copies the 4:3 SVG flags of flag-icons (MIT) into vendor/flags/ (served by GitHub Pages, no CDN).
   Usage: npm install --no-save flag-icons && npm run flags */
import { copyFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'node_modules', 'flag-icons', 'flags', '4x3');
const OUT = join(ROOT, 'vendor', 'flags');
if (!existsSync(SRC)) throw new Error('Run `npm install --no-save flag-icons` first');
mkdirSync(OUT, { recursive: true });
const files = readdirSync(SRC).filter((f) => f.endsWith('.svg'));
for (const f of files) copyFileSync(join(SRC, f), join(OUT, f));
copyFileSync(join(ROOT, 'node_modules', 'flag-icons', 'LICENSE'), join(OUT, 'LICENSE'));
console.log(`vendor/flags: ${files.length} flags`);
