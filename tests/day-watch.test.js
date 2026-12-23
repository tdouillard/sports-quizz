// node --test tests/  (day watch: a daily puzzle left open past UTC midnight offers the new one; no global DOM needed)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { watchDay, keyChanged, WATCH_MS } = await import(pathToFileURL(join(ROOT, 'src/ui/day-watch.js')).href);
const { todayKey, weekKey } = await import(pathToFileURL(join(ROOT, 'src/engine/seed.js')).href);

/** Fake document / window / timers. Listeners are kept in sets so the tests can count what is left. */
function fakeBrowser() {
  const docL = new Map(), winL = new Map();
  const bucket = (map, type) => { if (!map.has(type)) map.set(type, new Set()); return map.get(type); };
  const doc = {
    visibilityState: 'visible',
    addEventListener: (type, fn) => bucket(docL, type).add(fn),
    removeEventListener: (type, fn) => bucket(docL, type).delete(fn),
  };
  const win = {
    addEventListener: (type, fn) => bucket(winL, type).add(fn),
    removeEventListener: (type, fn) => bucket(winL, type).delete(fn),
  };
  const timers = new Map();
  let nextId = 1;
  const env = {
    document: doc,
    window: win,
    setInterval: (fn, ms) => { const id = nextId++; timers.set(id, { fn, ms }); return id; },
    clearInterval: (id) => { timers.delete(id); },
  };
  const count = (map) => [...map.values()].reduce((n, s) => n + s.size, 0);
  return {
    env, doc, timers,
    listenerCount: () => count(docL) + count(winL),
    fireDoc: (type) => { for (const fn of [...bucket(docL, type)]) fn({ type }); },
    firePage: () => { for (const fn of [...bucket(winL, 'pageshow')]) fn({ type: 'pageshow' }); },
    tick: () => { for (const { fn } of [...timers.values()]) fn(); },
  };
}

test('keyChanged: only a different key counts', () => {
  assert.equal(keyChanged('2026-12-23', '2026-12-23'), false);
  assert.equal(keyChanged('2026-12-23', '2026-12-24'), true);
  assert.equal(keyChanged('2026-W52', '2026-W53'), true);
});

test('a visible tab on a new day calls onNewDay once, then removes every listener and the timer', () => {
  const b = fakeBrowser();
  let now = '2026-12-23';
  let calls = 0;
  watchDay({ dateKey: '2026-12-23', currentKey: () => now, onNewDay: () => { calls++; }, env: b.env });
  assert.equal(b.timers.size, 1);
  assert.equal(b.timers.values().next().value.ms, WATCH_MS);
  now = '2026-12-24';
  b.fireDoc('visibilitychange');
  assert.equal(calls, 1);
  assert.equal(b.listenerCount(), 0, 'listeners removed after firing');
  assert.equal(b.timers.size, 0, 'timer cleared after firing');
  b.fireDoc('visibilitychange');
  b.firePage();
  b.tick();
  assert.equal(calls, 1, 'once, even if events keep coming');
});

test('nothing is called while the key is the same', () => {
  const b = fakeBrowser();
  let calls = 0;
  const stop = watchDay({ dateKey: '2026-12-23', currentKey: () => '2026-12-23', onNewDay: () => calls++, env: b.env });
  b.fireDoc('visibilitychange');
  b.firePage();
  b.tick();
  assert.equal(calls, 0);
  assert.equal(b.listenerCount(), 2, 'still watching');
  stop();
});

test('a hidden tab does not check; the return to visible does', () => {
  const b = fakeBrowser();
  let now = '2026-12-23';
  let calls = 0;
  watchDay({ dateKey: '2026-12-23', currentKey: () => now, onNewDay: () => calls++, env: b.env });
  now = '2026-12-24';
  b.doc.visibilityState = 'hidden';
  b.fireDoc('visibilitychange');
  assert.equal(calls, 0);
  b.doc.visibilityState = 'visible';
  b.fireDoc('visibilitychange');
  assert.equal(calls, 1);
});

test('pageshow (page restored from the back/forward cache) checks too', () => {
  const b = fakeBrowser();
  let now = '2026-12-23';
  let calls = 0;
  watchDay({ dateKey: '2026-12-23', currentKey: () => now, onNewDay: () => calls++, env: b.env });
  now = '2026-12-24';
  b.firePage();
  assert.equal(calls, 1);
});

test('the 60 s timer checks too (a phone asleep with the page visible but no event)', () => {
  const b = fakeBrowser();
  let now = '2026-12-23';
  let calls = 0;
  watchDay({ dateKey: '2026-12-23', currentKey: () => now, onNewDay: () => calls++, env: b.env });
  now = '2026-12-24';
  b.tick();
  assert.equal(calls, 1);
});

test('stop() removes every listener and the timer, and nothing fires afterwards', () => {
  const b = fakeBrowser();
  let now = '2026-12-23';
  let calls = 0;
  const stop = watchDay({ dateKey: '2026-12-23', currentKey: () => now, onNewDay: () => calls++, env: b.env });
  assert.equal(b.listenerCount(), 2);
  stop();
  stop(); // idempotent
  assert.equal(b.listenerCount(), 0);
  assert.equal(b.timers.size, 0);
  now = '2026-12-24';
  b.fireDoc('visibilitychange');
  b.firePage();
  b.tick();
  assert.equal(calls, 0);
});

test('weekly games watch the week key: a new day in the same week is not news', () => {
  const b = fakeBrowser();
  const wed = new Date('2026-12-23T12:00:00Z');
  const thu = new Date('2026-12-24T12:00:00Z');
  const nextMon = new Date('2026-12-28T12:00:00Z');
  assert.equal(weekKey(wed), weekKey(thu), 'same ISO week');
  assert.notEqual(weekKey(wed), weekKey(nextMon));
  let now = wed;
  let calls = 0;
  watchDay({ dateKey: weekKey(wed), currentKey: () => weekKey(now), onNewDay: () => calls++, env: b.env });
  now = thu;
  b.tick();
  assert.equal(calls, 0, 'Thursday of the same week');
  now = nextMon;
  b.tick();
  assert.equal(calls, 1, 'next week');
});

test('daily games watch the UTC day by default', () => {
  const b = fakeBrowser();
  let calls = 0;
  const stop = watchDay({ dateKey: todayKey(), onNewDay: () => calls++, env: b.env });
  b.tick();
  assert.equal(calls, 0, 'same UTC day');
  stop();
});
