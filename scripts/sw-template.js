/* Offline worker (classic script). The generated sw.js puts `const FILES = {path: sha256-base64}` in front of this code;
   run `npm run sw` after any change here or in the site. Files are keyed by URL + content hash, so an update only
   downloads the files that changed. The cache is 'dg-offline'. */
const CACHE = 'dg-offline';
const PARALLEL = 8;
const noop = () => {};

let running = null; // the fill in progress: one promise, shared by install and messages
let current = null; // { ctl: AbortController, stopped: boolean } of that fill

/* Cache key of a file: absolute URL + content hash (first 12 chars). Query strings are not part of the lookup. */
function keyOf(path) {
  return new URL(path, self.registration.scope).href + '?v=' + encodeURIComponent(FILES[path].slice(0, 12));
}

async function cachedUrls() {
  if (!(await caches.has(CACHE))) return new Set();
  const cache = await caches.open(CACHE);
  return new Set((await cache.keys()).map((request) => request.url));
}

async function broadcast(message) {
  const list = await self.clients.matchAll({ includeUncontrolled: true });
  for (const client of list) client.postMessage(message);
}

function fill() {
  if (!running) running = doFill().finally(() => { running = null; });
  return running;
}

async function doFill() {
  const job = { ctl: new AbortController(), stopped: false };
  current = job;
  try {
    const paths = Object.keys(FILES);
    const total = paths.length;
    const cache = await caches.open(CACHE);
    const have = await cachedUrls();
    const missing = paths.filter((path) => !have.has(keyOf(path)));
    let done = total - missing.length;
    let next = 0;
    let failure = null;

    const lane = async () => {
      while (next < missing.length && !job.ctl.signal.aborted) {
        const path = missing[next++];
        try {
          const res = await fetch(keyOf(path), { cache: 'no-cache', integrity: 'sha256-' + FILES[path], signal: job.ctl.signal });
          if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
          if (job.ctl.signal.aborted) return;
          await cache.put(keyOf(path), res);
          done += 1;
          if (done % 10 === 0) broadcast({ type: 'offline-progress', done, total }).catch(noop);
        } catch (err) {
          if (!failure && !job.stopped) failure = err;
          job.ctl.abort(); // the other lanes stop; files already stored stay, so a retry only fetches the rest
          return;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, missing.length) }, lane));

    if (job.stopped) throw new Error('offline download stopped');
    if (failure) {
      broadcast({ type: 'offline-error', done, total }).catch(noop);
      throw failure;
    }
    broadcast({ type: 'offline-ready', done, total }).catch(noop);
    return { done, total };
  } finally {
    if (current === job) current = null;
  }
}

async function status() {
  const have = await cachedUrls();
  const paths = Object.keys(FILES);
  return { done: paths.filter((path) => have.has(keyOf(path))).length, total: paths.length };
}

self.addEventListener('install', (event) => {
  // No skipWaiting here: a new version waits until the page asks (skip-waiting), so nothing changes under the player.
  event.waitUntil(fill());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set(Object.keys(FILES).map(keyOf));
    const cache = await caches.open(CACHE);
    for (const request of await cache.keys()) {
      if (!keep.has(request.url)) await cache.delete(request);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'fill') {
    event.waitUntil(fill().catch(noop));
  } else if (data.type === 'status') {
    event.waitUntil(status().then((s) => event.ports[0]?.postMessage(s), noop));
  } else if (data.type === 'skip-waiting') {
    self.skipWaiting();
  } else if (data.type === 'stop') {
    if (current) {
      current.stopped = true;
      current.ctl.abort();
    }
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const scope = new URL(self.registration.scope);
  if (!url.pathname.startsWith(scope.pathname)) return;

  let rel;
  try {
    rel = decodeURIComponent(url.pathname.slice(scope.pathname.length));
  } catch {
    return;
  }
  const folder = rel === '' || rel.endsWith('/');
  const file = folder ? rel + 'index.html' : rel;
  if (!folder && FILES[file] === undefined && FILES[file + '/index.html'] !== undefined) {
    // /play/mystery?x → /play/mystery/?x, as the static server does for a folder
    const to = new URL(url.href);
    to.pathname = url.pathname + '/';
    event.respondWith(Response.redirect(to.href));
    return;
  }
  if (FILES[file] === undefined) return; // not part of the offline site: the network handles it

  event.respondWith((async () => {
    // caches.match with cacheName never creates a missing cache
    const hit = await caches.match(keyOf(file), { cacheName: CACHE });
    return hit || fetch(request);
  })());
});
