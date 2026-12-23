import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migratePrefs } from '../src/engine/prefs-migrate.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/* Storage stub: a Map behind the Web Storage methods the code uses. */
function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function recorder() {
  const calls = { lang: [], theme: [] };
  return { calls, setLang: (v) => calls.lang.push(v), setTheme: (v) => calls.theme.push(v) };
}

const blockedStorage = {
  getItem() { throw new DOMException('blocked', 'SecurityError'); },
  setItem() { throw new DOMException('blocked', 'SecurityError'); },
  removeItem() { throw new DOMException('blocked', 'SecurityError'); },
};

test('migration: old dg.lang and dg.theme move to the Hub preferences, and the dg.* keys go', () => {
  const storage = memoryStorage({ 'dg.lang': 'fr', 'dg.theme': 'dark' });
  const rec = recorder();
  const moved = migratePrefs({ storage, cookiePrefs: {}, setLang: rec.setLang, setTheme: rec.setTheme });
  assert.deepEqual(rec.calls, { lang: ['fr'], theme: ['dark'] });
  assert.deepEqual(moved, { lang: 'fr', theme: 'dark' });
  assert.equal(storage.map.has('dg.lang'), false);
  assert.equal(storage.map.has('dg.theme'), false);
});

test('migration: the Hub choice wins over the old one (localStorage or cookie), and the old key still goes', () => {
  const storage = memoryStorage({ 'dg.lang': 'fr', 'hub.lang': 'de', 'dg.theme': 'dark' });
  const rec = recorder();
  migratePrefs({ storage, cookiePrefs: { theme: 'light' }, setLang: rec.setLang, setTheme: rec.setTheme });
  assert.deepEqual(rec.calls, { lang: [], theme: [] });
  assert.equal(storage.map.has('dg.lang'), false);
  assert.equal(storage.map.has('dg.theme'), false);
});

test('migration: an invalid old value is dropped, not saved', () => {
  const storage = memoryStorage({ 'dg.lang': 'es', 'dg.theme': 'blue' });
  const rec = recorder();
  const moved = migratePrefs({ storage, cookiePrefs: {}, setLang: rec.setLang, setTheme: rec.setTheme });
  assert.deepEqual(rec.calls, { lang: [], theme: [] });
  assert.deepEqual(moved, {});
  assert.equal(storage.map.size, 0);
});

test('migration: runs once (the second call finds nothing to move)', () => {
  const storage = memoryStorage({ 'dg.theme': 'dark' });
  const rec = recorder();
  migratePrefs({ storage, cookiePrefs: {}, setLang: rec.setLang, setTheme: rec.setTheme });
  const again = migratePrefs({ storage, cookiePrefs: {}, setLang: rec.setLang, setTheme: rec.setTheme });
  assert.deepEqual(again, {});
  assert.deepEqual(rec.calls.theme, ['dark']);
});

test('migration: blocked storage never throws', () => {
  const rec = recorder();
  assert.doesNotThrow(() => migratePrefs({ storage: blockedStorage, cookiePrefs: {}, setLang: rec.setLang, setTheme: rec.setTheme }));
  assert.doesNotThrow(() => migratePrefs({ storage: null, cookiePrefs: undefined, setLang: rec.setLang, setTheme: rec.setTheme }));
  assert.deepEqual(rec.calls, { lang: [], theme: [] });
});

test('migration: a localStorage getter that throws (blocked by the browser) never throws', () => {
  const rec = recorder();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new DOMException('blocked', 'SecurityError'); } });
  try {
    assert.doesNotThrow(() => migratePrefs({ cookiePrefs: {}, setLang: rec.setLang, setTheme: rec.setTheme }));
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});

/* The i18n tests share one module instance: the first test checks the migration that happens before the first read. */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
};
const { getLang, setLang, t, addStrings } = await import('../src/engine/i18n.js');

test('i18n: an old dg.lang is moved to the Hub key before the language is first read', () => {
  store.set('dg.lang', 'de');
  assert.equal(getLang(), 'de');
  assert.equal(store.has('dg.lang'), false);
  assert.equal(store.get('hub.lang'), 'de');
});

test('i18n: the language is cached, and setLang updates the cache', () => {
  assert.equal(getLang(), 'de');
  store.set('hub.lang', 'fr'); // another tab changes it: the cached language does not follow until setLang
  assert.equal(getLang(), 'de');
  assert.equal(setLang('fr'), 'fr');
  assert.equal(getLang(), 'fr');
  assert.equal(store.get('hub.lang'), 'fr');
  setLang('xx'); // unknown values fall back to English, like the kit
  assert.equal(getLang(), 'en');
});

test('i18n: t() uses the cached language and falls back to English', () => {
  addStrings({ en: { 'test.hello': 'Hello {n}' }, fr: { 'test.hello': 'Bonjour {n}' } });
  setLang('fr');
  assert.equal(t('test.hello', { n: 3 }), 'Bonjour 3');
  setLang('de');
  assert.equal(t('test.hello', { n: 3 }), 'Hello 3');
});

test('the Hub kit files are vendored (vendor/hub-kit) and the page loads the vendored theme-boot', () => {
  for (const file of ['prefs.js', 'theme-boot.js']) assert.ok(existsSync(join(ROOT, 'vendor', 'hub-kit', file)), file);
  assert.match(readFileSync(join(ROOT, 'vendor', 'hub-kit', 'prefs.js'), 'utf8'), /export function setLang/);
  assert.match(readFileSync(join(ROOT, 'vendor', 'hub-kit', 'theme-boot.js'), 'utf8'), /hub_prefs/);
  assert.equal(existsSync(join(ROOT, 'src', 'theme-boot.js')), false);
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /vendor\/hub-kit\/theme-boot\.js/);
  assert.doesNotMatch(html, /src\/theme-boot\.js/);
});
