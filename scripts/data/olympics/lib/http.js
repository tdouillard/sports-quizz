/* Cached, throttled HTTP access to Wikidata (SPARQL + API) and Wikipedia (parse/query API).
   Raw responses are cached under scripts/data/olympics/.cache/ (git-ignored). No API keys, no e-mail. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const CACHE = join(HERE, '..', '.cache');
export const UA = 'daily-games-data/0.1 (https://github.com/tdouillard/daily-games)';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const REFRESH = process.argv.includes('--refresh');
const lastCall = {};
const GAP = { wikidata: 1100, wikipedia: 300 };

/** GET with per-host throttle and retry on 429 / 5xx. Returns parsed JSON or throws. */
export async function getJSON(host, url, accept = 'application/json') {
  for (let attempt = 0; ; attempt++) {
    const wait = (lastCall[host] ?? 0) + GAP[host] - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall[host] = Date.now();
    let res;
    try {
      res = await fetch(url, { headers: { 'User-Agent': UA, Accept: accept } });
      if (res.ok) return await res.json(); // body errors (dropped sockets) are retried too
    } catch (e) {
      if (attempt >= 5) throw e;
      await sleep(5000 * (attempt + 1));
      continue;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 6) {
      await sleep(4000 * (attempt + 1) * (res.status === 429 ? 2 : 1));
      continue;
    }
    throw new Error(`HTTP ${res.status} for ${url.slice(0, 120)}`);
  }
}

const hash = (s) => createHash('sha1').update(s).digest('hex');

/** Read-through file cache: `producer()` runs only when no cached copy exists (or --refresh). */
export async function cached(ns, key, producer) {
  const dir = join(CACHE, ns);
  const file = join(dir, hash(key) + '.json');
  if (!REFRESH && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const value = await producer();
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(value));
  return value;
}

/** Wikidata SPARQL → array of plain {var: value} rows. */
export function sparql(query) {
  return cached('sparql', query, async () => {
    const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query);
    const j = await getJSON('wikidata', url, 'application/sparql-results+json');
    return j.results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
  });
}

/** Wikidata action API (e.g. wbgetentities) — cached. */
export function wikidataAPI(params) {
  const qs = new URLSearchParams({ format: 'json', ...params }).toString();
  return cached('wd-api', qs, () => getJSON('wikidata', 'https://www.wikidata.org/w/api.php?' + qs));
}

/** English Wikipedia API (cached). */
export function wpAPI(params) {
  const qs = new URLSearchParams({ format: 'json', formatversion: '2', ...params }).toString();
  return cached('wp-api', qs, () => getJSON('wikipedia', 'https://en.wikipedia.org/w/api.php?' + qs));
}

/** Wikitext of one page (follows redirects). Returns null when the page does not exist. */
export async function wikitext(title) {
  const j = await wpAPI({ action: 'parse', prop: 'wikitext', redirects: '1', page: title });
  if (j.error) return null;
  return j.parse.wikitext;
}

/** Members of a category (namespace 0 + 14 + others), all pages. */
export async function categoryMembers(cat) {
  const out = [];
  let cont = null;
  do {
    const j = await wpAPI({ action: 'query', list: 'categorymembers', cmtitle: cat, cmlimit: '500', ...(cont ? { cmcontinue: cont } : {}) });
    out.push(...j.query.categorymembers);
    cont = j.continue?.cmcontinue ?? null;
  } while (cont);
  return out;
}

/** Resolve titles → Wikidata QIDs through pageprops (redirects followed). Returns Map(title → QID). */
export async function titlesToQids(titles) {
  const map = new Map();
  const uniq = [...new Set(titles)];
  for (let i = 0; i < uniq.length; i += 50) {
    const batch = uniq.slice(i, i + 50);
    const j = await wpAPI({ action: 'query', prop: 'pageprops', ppprop: 'wikibase_item', redirects: '1', titles: batch.join('|') });
    const norm = Object.fromEntries((j.query.normalized ?? []).map((n) => [n.from, n.to]));
    const redir = Object.fromEntries((j.query.redirects ?? []).map((r) => [r.from, r.to]));
    const qidOf = {};
    for (const p of j.query.pages) if (p.pageprops?.wikibase_item) qidOf[p.title] = p.pageprops.wikibase_item;
    for (const t of batch) {
      const canon = norm[t] ?? t;
      const final = redir[canon] ?? canon;
      if (qidOf[final]) map.set(t, qidOf[final]);
    }
  }
  return map;
}
