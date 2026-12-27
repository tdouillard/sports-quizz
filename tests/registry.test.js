// The sports and games list (src/registry.js): every game is valid, and the all-sports helper.
// Run: node --test tests/registry.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPORTS, GAMES, ALL_SPORTS, gameById, isAllSports } from '../src/registry.js';
import { ICONS } from '../src/icons.js';

const SPORT_IDS = SPORTS.map((s) => s.id);
const LANGS = ['en', 'fr', 'de'];

test('the four sports stay the same', () => {
  assert.deepEqual(SPORT_IDS, ['nba', 'football', 'olympics', 'lol']);
  assert.equal(ALL_SPORTS, 'all');
});

test('every game lists the four sport ids, or exactly [all]', () => {
  for (const g of GAMES) {
    if (isAllSports(g)) {
      assert.deepEqual(g.sports, [ALL_SPORTS], g.id);
    } else {
      assert.ok(g.sports.length > 0, `${g.id}: no sports`);
      for (const s of g.sports) assert.ok(SPORT_IDS.includes(s), `${g.id}: unknown sport ${s}`);
    }
  }
});

test('every game has a name and a description in en, fr and de', () => {
  for (const g of GAMES) {
    for (const field of ['name', 'desc']) {
      for (const lang of LANGS) {
        assert.equal(typeof g[field]?.[lang], 'string', `${g.id}.${field}.${lang}`);
        assert.ok(g[field][lang].trim().length > 0, `${g.id}.${field}.${lang} is empty`);
      }
    }
  }
});

test('every game and sport icon exists in ICONS', () => {
  for (const g of GAMES) assert.ok(Object.hasOwn(ICONS, g.icon), `${g.id}: icon ${g.icon}`);
  for (const s of SPORTS) assert.ok(Object.hasOwn(ICONS, s.icon), `${s.id}: icon ${s.icon}`);
});

test('game ids are unique and every game is found by its id', () => {
  const ids = GAMES.map((g) => g.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const g of GAMES) assert.equal(gameById(g.id), g);
});

test('photo-memory is the all-sports game, last in the list', () => {
  const last = GAMES.at(-1);
  assert.equal(last.id, 'photo-memory');
  assert.deepEqual(last.sports, ['all']);
  assert.equal(last.icon, 'image');
});

test('isAllSports is true only for a game whose sports are exactly [all]', () => {
  assert.equal(isAllSports({ sports: ['all'] }), true);
  assert.equal(isAllSports({ sports: ['nba'] }), false);
  assert.equal(isAllSports({ sports: ['nba', 'all'] }), false);
  assert.equal(isAllSports({ sports: ['all', 'all'] }), false);
  assert.equal(isAllSports(gameById('mystery')), false);
  assert.equal(isAllSports(gameById('photo-memory')), true);
});
