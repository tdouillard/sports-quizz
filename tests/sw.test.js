// Offline worker: sw.js is generated (npm run sw), its file list, the manifest, and its behaviour in node:vm.
// Run: node --test tests/sw.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { GAMES } from '../src/registry.js';
import { listFiles, buildSw, isOffline, CHANGELOGS } from '../scripts/sw.js';
import { manifestJson } from '../scripts/pages.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = listFiles();

test('sw.js on disk is the generated worker (run npm run sw)', () => {
  assert.equal(readFileSync(join(ROOT, 'sw.js'), 'utf8'), buildSw(), 'sw.js is stale: run npm run sw');
});

test('manifest.webmanifest on disk is the generated manifest (run npm run pages)', () => {
  assert.equal(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'), manifestJson(), 'manifest is stale: run npm run pages');
});

test('the offline list has every game page, the index and all the data', () => {
  assert.ok(files.includes('index.html'));
  for (const g of GAMES) assert.ok(files.includes(`play/${g.id}/index.html`), `play/${g.id}`);
  const dataFiles = readdirSync(join(ROOT, 'data'), { recursive: true }).filter((f) => f.endsWith('.json'));
  assert.ok(dataFiles.length > 0);
  for (const f of dataFiles) assert.ok(files.includes(`data/${f}`), `data/${f}`);
});

test('the offline list has no fixtures, no worker, no tests, docs, screenshots or scripts', () => {
  for (const f of files) {
    assert.ok(!f.includes('fixtures'), f);
    assert.ok(!/^(sw\.js|tests\/|docs\/|screenshots\/|scripts\/|LICENSE)/.test(f), f);
    assert.ok(!f.endsWith('.md') || CHANGELOGS.includes(f), f);
    assert.ok(!f.split('/').some((p) => p.startsWith('.')), f);
  }
  assert.ok(!files.includes('assets/og-image.png'));
});

test('the offline list has the changelog and its translations (the "What\'s new" panel) and no other Markdown file', () => {
  assert.deepEqual(CHANGELOGS, ['CHANGELOG.md', 'CHANGELOG.fr.md', 'CHANGELOG.de.md']);
  for (const f of CHANGELOGS) {
    assert.ok(files.includes(f), f);
    assert.ok(isOffline(f), f);
  }
  assert.deepEqual(files.filter((f) => f.endsWith('.md')), [...CHANGELOGS].sort());
  for (const f of ['CHANGELOG.es.md', 'README.md', 'PLAN.md', 'CONTRIBUTING.md', 'CLAUDE.md', 'AGENTS.md', 'docs/DATA.md', 'play/x/CHANGELOG.md', 'play/x/CHANGELOG.fr.md']) {
    assert.ok(!isOffline(f), f);
    assert.ok(!files.includes(f), f);
  }
});

test('the changelog panel files are offline (vendor/hub-kit, the copies of kit-v0.5.0)', () => {
  for (const f of ['vendor/hub-kit/changelog.js', 'vendor/hub-kit/elements/changelog.js', 'vendor/hub-kit/elements/changelog.css']) {
    assert.ok(files.includes(f), f);
  }
});

test('flags: only the codes src/ui/badge.js can request', () => {
  const flags = files.filter((f) => f.startsWith('vendor/flags/'));
  assert.ok(flags.includes('vendor/flags/fr.svg'));
  assert.ok(flags.includes('vendor/flags/gb-eng.svg'));
  assert.ok(!flags.some((f) => /pt-20|es-ct|unknown/.test(f)), 'codes badge.js cannot request');
  assert.ok(isOffline('vendor/flags/de.svg') && !isOffline('vendor/flags/pt-20.svg') && !isOffline('vendor/flags/fr.svg.bak'));
});

test('the list is sorted and deterministic', () => {
  assert.deepEqual(files, [...files].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  assert.deepEqual(listFiles(), files);
});

test('every manifest icon exists and has the declared size; shortcuts point to game pages', () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.id, '/');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) {
    const path = join(ROOT, icon.src);
    assert.ok(existsSync(path), icon.src);
    const png = readFileSync(path);
    const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
    assert.equal(`${w}x${h}`, icon.sizes, icon.src);
    assert.ok(files.includes(icon.src), `${icon.src} is cached offline`);
  }
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));
  assert.equal(manifest.shortcuts.length, GAMES.length);
  for (const s of manifest.shortcuts) assert.ok(existsSync(join(ROOT, s.url, 'index.html')), s.url);
});

/* ---- the worker, in a vm with fake caches, fetch and clients ---- */

const SCOPE = 'https://example.org/';

class FakeResponse {
  constructor(body, { status = 200, headers = {} } = {}) {
    this.body = body;
    this.status = status;
    this.ok = status >= 200 && status < 300;
    this.headers = headers;
  }
  static redirect(url, status = 302) { return new FakeResponse(null, { status, headers: { location: url } }); }
}

function makeWorld({ failOn = new Set(), onDownload = null } = {}) {
  // failOn: paths whose download answers 500 (the test can clear it to simulate the network coming back)
  const stores = new Map(); // cache name -> Map(key -> response)
  const downloads = []; // paths fetched for the cache
  const network = []; // requests sent to the network by the fetch handler
  const messages = []; // messages posted to clients
  let claimed = false;
  let skipped = false;
  const listeners = {};

  const keyOf = (req) => (typeof req === 'string' ? req : req.url);
  const cacheApi = (map) => ({
    async keys() { return [...map.keys()].map((url) => ({ url })); },
    async put(req, res) { map.set(keyOf(req), res); },
    async delete(req) { return map.delete(keyOf(req)); },
  });
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      return cacheApi(stores.get(name));
    },
    async has(name) { return stores.has(name); },
    async delete(name) { return stores.delete(name); },
    async match(req, { cacheName } = {}) {
      const map = stores.get(cacheName);
      return map?.get(keyOf(req));
    },
  };
  const fetch = async (input, options) => {
    if (typeof input === 'string') {
      const path = new URL(input).pathname.slice(1);
      downloads.push({ path, options });
      if (onDownload) onDownload(downloads.length, path);
      if (failOn.has(path)) return new FakeResponse('', { status: 500 });
      return new FakeResponse(path);
    }
    network.push(input.url);
    return new FakeResponse(`network:${input.url}`);
  };
  const self = {
    registration: { scope: SCOPE },
    location: new URL(`${SCOPE}sw.js`),
    clients: {
      async matchAll() { return [{ postMessage: (m) => messages.push(m) }]; },
      async claim() { claimed = true; },
    },
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    skipWaiting() { skipped = true; },
  };
  const context = vm.createContext({ self, caches, fetch, URL, AbortController, Response: FakeResponse, console });
  vm.runInContext(buildSw(), context);
  const FILES = vm.runInContext('FILES', context);

  // Dispatches an event; resolves when every waitUntil promise is settled. Returns the respondWith promise, if any.
  const dispatch = async (type, init = {}) => {
    const waits = [];
    let responded;
    const event = { ...init, waitUntil: (p) => waits.push(p), respondWith: (p) => { responded = p; } };
    for (const fn of listeners[type] ?? []) fn(event);
    return { waits, responded, event };
  };
  const run = async (type, init) => {
    const r = await dispatch(type, init);
    await Promise.all(r.waits);
    return r;
  };
  const cache = () => stores.get('dg-offline') ?? new Map();
  const fill = (init) => run('message', { data: { type: 'fill' }, ...init });
  const stored = () => [...cache().keys()];
  const expectedKeys = () => Object.keys(FILES).map((p) => `${SCOPE}${p}?v=${encodeURIComponent(FILES[p].slice(0, 12))}`);

  return {
    FILES, caches, dispatch, run, fill, stored, expectedKeys, cache, downloads, network, messages, stores,
    failOn, get claimed() { return claimed; }, get skipped() { return skipped; },
  };
}

const fetchEvent = (url, method = 'GET') => ({ request: { url, method } });

test('install stores every file, each checked against its hash', async () => {
  const w = makeWorld();
  await w.run('install');
  const total = Object.keys(w.FILES).length;
  assert.equal(w.stored().length, total);
  assert.deepEqual(w.stored().sort(), w.expectedKeys().sort());
  assert.equal(w.downloads.length, total);
  for (const d of w.downloads) assert.equal(d.options.integrity, `sha256-${w.FILES[d.path]}`, d.path);
  assert.equal(w.downloads[0].options.cache, 'no-cache');
  // objects made in the vm context have another prototype: compare plain copies
  assert.deepEqual(JSON.parse(JSON.stringify(w.messages.at(-1))), { type: 'offline-ready', done: total, total });
  assert.ok(w.messages.some((m) => m.type === 'offline-progress'));
  assert.ok(w.messages.filter((m) => m.type === 'offline-progress').every((m) => m.done % 10 === 0));
});

test('no skipWaiting on install; skipWaiting only on the page request', async () => {
  const w = makeWorld();
  await w.run('install');
  assert.equal(w.skipped, false);
  await w.run('message', { data: { type: 'skip-waiting' } });
  assert.equal(w.skipped, true);
});

test('a failed file rejects; the files already stored stay and a retry only fetches the missing ones', async () => {
  const broken = 'src/home.js';
  const w = makeWorld({ failOn: new Set([broken]) });
  await assert.rejects(w.run('install'));
  const total = Object.keys(w.FILES).length;
  assert.ok(w.stored().length < total);
  assert.ok(!w.stored().includes(`${SCOPE}${broken}?v=${encodeURIComponent(w.FILES[broken].slice(0, 12))}`));
  assert.ok(w.messages.some((m) => m.type === 'offline-error'));
  const before = new Set(w.stored());
  const missing = w.expectedKeys().filter((k) => !before.has(k)).map((k) => k.slice(SCOPE.length, k.indexOf('?v=')));

  // retry: the network is back
  w.failOn.clear();
  w.downloads.length = 0;
  await w.fill();
  assert.deepEqual(w.downloads.map((d) => d.path).sort(), missing.sort());
  assert.equal(w.stored().length, total);
});

test('a second fill while one runs returns the same work (no duplicate downloads)', async () => {
  const w = makeWorld();
  const first = w.run('install');
  await w.fill();
  await first;
  assert.equal(w.downloads.length, Object.keys(w.FILES).length);
});

test('stop: a download in progress writes nothing more and reports nothing', async () => {
  let sizeAtStop = null;
  const w = makeWorld({
    onDownload: (n) => {
      if (n === 3) {
        sizeAtStop = w.stored().length;
        w.dispatch('message', { data: { type: 'stop' } });
      }
    },
  });
  await assert.rejects(w.run('install'));
  assert.equal(w.stored().length, sizeAtStop, 'nothing written after stop');
  assert.ok(sizeAtStop < Object.keys(w.FILES).length);
  assert.ok(!w.messages.some((m) => m.type === 'offline-ready' || m.type === 'offline-error'));
});

test('status replies on the port with done and total', async () => {
  const w = makeWorld();
  let reply = null;
  const port = { postMessage: (m) => { reply = m; } };
  await w.run('message', { data: { type: 'status' }, ports: [port] });
  assert.deepEqual(JSON.parse(JSON.stringify(reply)), { done: 0, total: Object.keys(w.FILES).length });
  await w.run('install');
  await w.run('message', { data: { type: 'status' }, ports: [port] });
  assert.equal(reply.done, reply.total);
});

test('activation removes the keys that are not in this version, keeps the rest, and claims clients', async () => {
  const w = makeWorld();
  await w.run('install');
  w.cache().set(`${SCOPE}old/app.js?v=abcdefabcdef`, new FakeResponse('old'));
  await w.run('activate');
  assert.ok(!w.stored().includes(`${SCOPE}old/app.js?v=abcdefabcdef`));
  assert.deepEqual(w.stored().sort(), w.expectedKeys().sort());
  assert.equal(w.claimed, true);
});

test("'/play/mystery/?sport=nba' is served from the cache, without the query", async () => {
  const w = makeWorld();
  await w.run('install');
  const { responded } = await w.dispatch('fetch', fetchEvent(`${SCOPE}play/mystery/?sport=nba`));
  const res = await responded;
  assert.equal(res.body, 'play/mystery/index.html');
});

test("'/play/mystery?sport=nba' redirects to '/play/mystery/?sport=nba'", async () => {
  const w = makeWorld();
  await w.run('install');
  const { responded } = await w.dispatch('fetch', fetchEvent(`${SCOPE}play/mystery?sport=nba`));
  const res = await responded;
  assert.equal(res.status, 302);
  assert.equal(res.headers.location, `${SCOPE}play/mystery/?sport=nba`);
});

test('other origins, fixtures, the stats script and POST are not handled (the network does them)', async () => {
  const w = makeWorld();
  await w.run('install');
  for (const [url, method] of [
    ['https://stats.tdouillard.fr/s.js', 'GET'],
    ['https://example.org/tests/fixtures/nba/players.json', 'GET'],
    ['https://example.org/puzzles/logic-grid/fixtures/nba.json', 'GET'],
    ['https://example.org/play/mystery/', 'POST'],
  ]) {
    const { responded } = await w.dispatch('fetch', fetchEvent(url, method));
    assert.equal(responded, undefined, `${method} ${url}`);
  }
});

test('a missing cached file goes to the network', async () => {
  const w = makeWorld();
  await w.run('install');
  w.cache().delete(`${SCOPE}src/home.js?v=${encodeURIComponent(w.FILES['src/home.js'].slice(0, 12))}`);
  const { responded } = await w.dispatch('fetch', fetchEvent(`${SCOPE}src/home.js?x=1`));
  assert.equal((await responded).body, `network:${SCOPE}src/home.js?x=1`);
});

test('a fetch never recreates a deleted cache', async () => {
  const w = makeWorld();
  const { responded } = await w.dispatch('fetch', fetchEvent(`${SCOPE}play/mystery/`));
  assert.equal((await responded).body, `network:${SCOPE}play/mystery/`);
  assert.equal(w.stores.has('dg-offline'), false);
});
