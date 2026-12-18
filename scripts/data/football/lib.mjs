// Shared helpers for the football pipeline: polite HTTP with retry, SPARQL, Wikipedia parse, file cache.
// Node 20+, no dependencies. Every network response is cached under .cache/ (git-ignored).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const CACHE = join(HERE, '.cache');
export const OUT = join(HERE, '..', '..', '..', 'data', 'football');
export const UA = 'daily-games-data/0.1 (https://github.com/tdouillard/daily-games)';
export const REFRESH = process.argv.includes('--refresh');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let lastCall = 0;
// ~1 request per second to Wikidata / Wikipedia, as asked by their usage policies.
async function throttle() {
  const wait = lastCall + 1000 - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
}

async function getWithRetry(url, opts, label) {
  for (let attempt = 0; attempt < 6; attempt++) {
    await throttle();
    let res;
    try {
      res = await fetch(url, { ...opts, signal: AbortSignal.timeout(150_000) });
    } catch (e) {
      console.error(`  network error on ${label}: ${e.message} (retry ${attempt + 1})`);
      await sleep(2000 * (attempt + 1));
      continue;
    }
    if (res.ok) return res;
    if (res.status === 429 || res.status >= 500) {
      const retryAfter = Number(res.headers.get('retry-after')) || 0;
      const wait = Math.max(retryAfter * 1000, 3000 * 2 ** attempt);
      console.error(`  HTTP ${res.status} on ${label}, backing off ${wait / 1000}s`);
      await sleep(wait);
      continue;
    }
    throw new Error(`HTTP ${res.status} on ${label}`);
  }
  throw new Error(`gave up on ${label}`);
}

function cachePath(kind, key) {
  const h = createHash('sha1').update(key).digest('hex').slice(0, 16);
  const dir = join(CACHE, kind);
  mkdirSync(dir, { recursive: true });
  return join(dir, `${h}.json`);
}

// Cached SPARQL query → array of plain objects {var: value}. Values are reduced to entity ids / literals.
export async function sparql(query, name = 'q') {
  const p = cachePath('sparql', query);
  if (!REFRESH && existsSync(p)) return JSON.parse(readFileSync(p, 'utf8'));
  const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query);
  let json = null;
  for (let attempt = 0; attempt < 4 && !json; attempt++) {
    try {
      const res = await getWithRetry(url, {
        headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json' },
      }, `sparql ${name}`);
      json = await res.json(); // a dropped connection while reading the body also counts as a retry
    } catch (e) {
      console.error(`  ${name}: ${e.message} (attempt ${attempt + 1})`);
      await sleep(5000 * (attempt + 1));
    }
  }
  if (!json) throw new Error(`sparql ${name}: gave up`);
  const rows = json.results.bindings.map((b) =>
    Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value.replace('http://www.wikidata.org/entity/', '')])));
  writeFileSync(p, JSON.stringify(rows));
  return rows;
}

// Cached Wikipedia (en) wikitext of a page.
export async function wikitext(title) {
  const p = cachePath('wiki', title);
  if (!REFRESH && existsSync(p)) return JSON.parse(readFileSync(p, 'utf8')).wikitext;
  const url = 'https://en.wikipedia.org/w/api.php?action=parse&prop=wikitext&format=json&formatversion=2&redirects=1&page=' + encodeURIComponent(title);
  const res = await getWithRetry(url, { headers: { 'User-Agent': UA } }, `wiki ${title}`);
  const json = await res.json();
  if (json.error) throw new Error(`wiki ${title}: ${json.error.info}`);
  writeFileSync(p, JSON.stringify({ title, wikitext: json.parse.wikitext }));
  return json.parse.wikitext;
}

// Cached Wikipedia (en) API call for a query string, e.g. 'action=query&redirects=1&titles=A|B'.
export async function wikiApi(query) {
  const p = cachePath('api', query);
  if (!REFRESH && existsSync(p)) return JSON.parse(readFileSync(p, 'utf8'));
  const res = await getWithRetry(`https://en.wikipedia.org/w/api.php?format=json&${query}`, { headers: { 'User-Agent': UA } }, `api ${query.slice(0, 40)}`);
  const json = await res.json();
  writeFileSync(p, JSON.stringify(json));
  return json;
}

// Batch helper: run fn over chunks, returns concatenated results.
export async function chunked(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await fn(items.slice(i, i + size), i)));
  return out;
}
