// Versions: CHANGELOG.md, package.json and src/version.js agree, and the changelog keeps its format.
// Run: node --test tests/version.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { versionJs } from '../scripts/pages.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

const entries = read('CHANGELOG.md').split(/^## /m).slice(1).map((text) => {
  const [heading, ...body] = text.split('\n');
  const match = /^(\d+)\.(\d+)\.(\d+) - (\d{4}-\d{2}-\d{2})$/.exec(heading);
  return { heading, body: body.join('\n'), numbers: match?.slice(1, 4).map(Number), date: match?.[4] };
});

test('the version at the top of CHANGELOG.md is the one in package.json', () => {
  assert.equal(entries[0].numbers?.join('.'), JSON.parse(read('package.json')).version);
});

test('src/version.js on disk is the generated file (run npm run pages)', () => {
  assert.equal(read('src/version.js'), versionJs(), 'src/version.js is stale: run npm run pages, then npm run sw');
});

test('every version has a number, a date, and changes that match its bump', () => {
  for (const { heading, body, numbers } of entries) {
    assert.ok(numbers, `"## ${heading}" is not "## x.y.z - YYYY-MM-DD"`);
    const section = numbers[2] > 0 ? 'Patch' : numbers[1] > 0 ? 'Minor' : 'Major';
    assert.match(body, new RegExp(`^### ${section} Changes\\n\\n- `, 'm'), `${heading}: no "### ${section} Changes" list`);
  }
});

test('versions go from newest to oldest, each one once', () => {
  for (let i = 1; i < entries.length; i++) {
    const [newer, older] = [entries[i - 1], entries[i]];
    const at = newer.numbers.findIndex((n, k) => n !== older.numbers[k]);
    assert.ok(at >= 0 && newer.numbers[at] > older.numbers[at], `${newer.heading} is above ${older.heading}`);
    assert.ok(newer.date >= older.date, `${newer.heading} is dated before ${older.heading}`);
  }
});
