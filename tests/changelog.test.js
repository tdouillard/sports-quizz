// The version line and the "What's new" panel (<hub-changelog>, vendor/hub-kit/elements/changelog.js): what the panel shows
// for the real CHANGELOG.md, the version the line shows, and the URL it fetches. The DOM itself is checked in a browser.
// Run: node --test tests/changelog.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { versionsOf, versionText, textsFor, seenKey, hasUnseen, markSeen } from '../vendor/hub-kit/elements/changelog.js';
import { changelogSections } from '../vendor/hub-kit/changelog.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const packageVersion = JSON.parse(read('package.json')).version;
const versions = versionsOf(read('CHANGELOG.md'));

test('the panel opens with the top entry of the real CHANGELOG.md, and it is the package.json version', () => {
  assert.ok(versions.length > 5, 'more than 5 versions: the panel shows "Show older versions"');
  assert.equal(versions[0].version, packageVersion);
  assert.equal(versions[0].date, read('CHANGELOG.md').match(/^## \S+ - (\S+)$/m)[1]);
});

test('the line shows the package.json version: src/ui/menu.js passes it, and the app id is the repo name', () => {
  const menu = read('src/ui/menu.js');
  assert.match(menu, /el\('hub-changelog', \{ version: VERSION, 'app-id': 'sports-quizz', src: CHANGELOG_URL \}\)/);
  assert.equal(JSON.parse(read('package.json')).version, read('src/version.js').match(/VERSION = '([^']+)'/)[1]);
  assert.equal(versionText(textsFor('fr').version, packageVersion), `Version ${packageVersion}`);
});

test('the changelog URL resolves to the CHANGELOG.md at the site root, from the module (any page)', () => {
  const moduleUrl = pathToFileURL(join(ROOT, 'src', 'ui', 'menu.js'));
  assert.equal(new URL('../../CHANGELOG.md', moduleUrl).href, pathToFileURL(join(ROOT, 'CHANGELOG.md')).href);
});

test('every version has changes to show, without commit hashes', () => {
  for (const entry of versions) {
    const items = changelogSections(entry).flatMap((section) => section.items);
    assert.ok(items.length > 0, entry.version);
    for (const item of items) assert.doesNotMatch(item, /\([0-9a-f]{7}/, entry.version);
  }
});

test('the dot: a stored older version shows it, a new visitor gets no dot, opening stores the version', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  const key = seenKey('sports-quizz');
  assert.equal(key, 'hub.changelog.sports-quizz');
  assert.equal(hasUnseen(storage, 'sports-quizz', packageVersion), false);
  assert.equal(store.get(key), packageVersion);
  store.set(key, '0.1.0');
  assert.equal(hasUnseen(storage, 'sports-quizz', packageVersion), true);
  markSeen(storage, 'sports-quizz', packageVersion);
  assert.equal(hasUnseen(storage, 'sports-quizz', packageVersion), false);
});
