/* Runs the whole NBA pipeline: teams → players → lists, then validates data/nba with scripts/data/check.js.
   Usage: node scripts/data/nba/build.js            (uses .cache/ for every download; a rerun takes minutes)
          node scripts/data/nba/build.js --fresh    (empties .cache/ first: a full re-download, slow) */
import { execFileSync } from 'node:child_process';
import { rmSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const cache = join(HERE, '.cache');

mkdirSync(cache, { recursive: true });
if (process.argv.includes('--fresh')) {
  for (const f of readdirSync(cache)) if (f !== '.gitignore') rmSync(join(cache, f), { force: true });
  console.log('cache emptied');
}

const started = Date.now();
for (const step of ['build-teams.js', 'build-players.js', 'build-lists.js']) {
  const t = Date.now();
  console.log(`\n=== ${step}`);
  execFileSync(process.execPath, [join(HERE, step)], { stdio: 'inherit', cwd: ROOT });
  console.log(`=== ${step} done in ${((Date.now() - t) / 1000).toFixed(0)} s`);
}
console.log(`\nall steps: ${((Date.now() - started) / 1000).toFixed(0)} s`);
execFileSync(process.execPath, [join(ROOT, 'scripts', 'data', 'check.js'), '--sport', 'nba'], { stdio: 'inherit', cwd: ROOT });
