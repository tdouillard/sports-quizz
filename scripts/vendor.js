/* Copies the Hub's shared kit files into vendor/hub-kit/, byte for byte. Never edit the copies: change them in the Hub.
   The files come from the Hub's tag kit-v0.4.0. Run: `HUB_DIR=/path/to/hub npm run vendor` (default: ../hub, next to this repo). */
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HUB_DIR = resolve(process.env.HUB_DIR || join(ROOT, '..', 'hub'));
const FILES = ['prefs.js', 'theme-boot.js', 'changelog.js', 'elements/changelog.js', 'elements/changelog.css'];
const DEST = join(ROOT, 'vendor', 'hub-kit');

const missing = FILES.map((f) => join(HUB_DIR, 'kit', f)).filter((p) => !existsSync(p));
if (missing.length) {
  console.error(`No Hub kit found at ${join(HUB_DIR, 'kit')} (missing: ${missing.map((p) => p.split('/').pop()).join(', ')}).`);
  console.error('Clone the Hub next to this repo, or set HUB_DIR to a checkout of it (tag kit-v0.4.0).');
  process.exit(1);
}

for (const file of FILES) {
  mkdirSync(dirname(join(DEST, file)), { recursive: true });
  copyFileSync(join(HUB_DIR, 'kit', file), join(DEST, file));
}
console.log(`vendor/hub-kit: ${FILES.join(', ')} copied from ${join(HUB_DIR, 'kit')}`);
