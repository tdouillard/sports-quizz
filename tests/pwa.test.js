// Offline mode decision (src/pwa.js). The module must import in Node: browser globals are read only when called.
// Run: node --test tests/pwa.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveOffline, getPwaState } from '../src/pwa.js';

test('resolveOffline: the stored choice wins, an installed app turns offline on, a visitor stays off', () => {
  const table = [
    [{ pref: true, installed: false }, { enabled: true, save: false }],
    [{ pref: true, installed: true }, { enabled: true, save: false }],
    [{ pref: false, installed: false }, { enabled: false, save: false }],
    [{ pref: false, installed: true }, { enabled: false, save: false }],
    [{ pref: null, installed: true }, { enabled: true, save: true }],
    [{ pref: null, installed: false }, { enabled: false, save: false }],
  ];
  for (const [input, expected] of table) {
    assert.deepEqual(resolveOffline(input), expected, JSON.stringify(input));
  }
});

test('before initPwa(), the state is off and nothing is registered', () => {
  const state = getPwaState();
  assert.equal(state.status, 'off');
  assert.equal(state.enabled, false);
  assert.equal(state.canInstall, false);
});
