import { test } from 'node:test';
import assert from 'node:assert/strict';

// Tiny localStorage stub. It must exist before storage.js is imported, so storage.js is loaded dynamically below.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
  clear: () => store.clear(),
};
const { recordDaily, getStats } = await import('../src/engine/storage.js');

test('recordDaily stores the last score of the game', () => {
  store.clear();
  recordDaily('mystery', 'nba', '2026-12-18', { won: true, score: 4 });
  assert.equal(getStats('mystery', 'nba').lastScore, 4);
});

test('recordDaily stores null as lastScore when the result has no score', () => {
  store.clear();
  recordDaily('mystery', 'nba', '2026-12-18', { won: false });
  assert.equal(getStats('mystery', 'nba').lastScore, null);
});

test('recordDaily keeps the score of the latest day and ignores a second record on the same day', () => {
  store.clear();
  recordDaily('connections', 'lol', '2026-12-18', { won: true, score: '3/4' });
  recordDaily('connections', 'lol', '2026-12-19', { won: false, score: '0/4' });
  assert.equal(getStats('connections', 'lol').lastScore, '0/4');
  recordDaily('connections', 'lol', '2026-12-19', { won: true, score: '4/4' });
  assert.equal(getStats('connections', 'lol').lastScore, '0/4');
  assert.equal(getStats('connections', 'lol').lastWon, false);
});

test('recordDaily keeps the other stats unchanged', () => {
  store.clear();
  recordDaily('fill-list', 'football', '2026-12-18', { won: true, score: 18 });
  recordDaily('fill-list', 'football', '2026-12-19', { won: true, score: 20 });
  const s = getStats('fill-list', 'football');
  assert.equal(s.played, 2);
  assert.equal(s.won, 2);
  assert.equal(s.streak, 2);
  assert.equal(s.lastDate, '2026-12-19');
  assert.deepEqual(s.dist, { 18: 1, 20: 1 });
});
