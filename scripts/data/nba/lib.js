/* Shared helpers for the NBA data pipeline (Node 20+, no dependencies).
   Every HTTP response is cached in scripts/data/nba/.cache/ so reruns are fast.
   Only open sources: Wikidata (CC0) and Wikipedia (CC BY-SA). */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const CACHE = join(HERE, '.cache');
export const OUT = join(HERE, '..', '..', '..', 'data', 'nba');
mkdirSync(CACHE, { recursive: true });
mkdirSync(OUT, { recursive: true });

export const UA = 'daily-games-data/0.1 (https://github.com/tdouillard/daily-games)';
const HEADERS = { 'User-Agent': UA };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Minimum delay between two network requests to the same host.
const lastHit = {};
async function politeWait(host, ms) {
  const wait = (lastHit[host] ?? 0) + ms - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit[host] = Date.now();
}

/** GET a URL (text), with cache, retries on 429/5xx and network errors. */
export async function getText(url, { accept, host, minDelay = 1000, cacheKey } = {}) {
  const key = cacheKey ?? createHash('sha1').update(url + (accept ?? '')).digest('hex');
  const file = join(CACHE, key + '.txt');
  if (existsSync(file)) return readFileSync(file, 'utf8');
  const h = host ?? new URL(url).host;
  for (let attempt = 1; ; attempt++) {
    await politeWait(h, minDelay);
    try {
      const res = await fetch(url, { headers: { ...HEADERS, ...(accept ? { Accept: accept } : {}) } });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url.slice(0, 120)}`);
      const text = await res.text();
      writeFileSync(file, text);
      return text;
    } catch (e) {
      if (attempt >= 6) throw new Error(`giving up after ${attempt} tries: ${e.message}`);
      const backoff = 3000 * attempt;
      console.warn(`  retry ${attempt} (${e.message}) in ${backoff} ms`);
      await sleep(backoff);
    }
  }
}

/** Run a SPARQL query on Wikidata; returns the bindings array with plain values. */
export async function sparql(query, label = 'sparql') {
  const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query);
  const text = await getText(url, { accept: 'application/sparql-results+json', host: 'query.wikidata.org', minDelay: 1200, cacheKey: 'sparql-' + createHash('sha1').update(query).digest('hex') });
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`${label}: invalid JSON`); }
  return json.results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
}

/** Wikidata QID from an entity URL. */
export const qid = (uri) => (uri ? uri.split('/').pop() : null);

/** wbgetentities for many ids (batches of 50). Returns { Qid: entity }. */
export async function getEntities(ids, props = 'labels|claims|sitelinks|aliases', langs = 'en') {
  const out = {};
  const uniq = [...new Set(ids)].filter(Boolean);
  for (let i = 0; i < uniq.length; i += 50) {
    const chunk = uniq.slice(i, i + 50);
    const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&ids=${chunk.join('|')}&props=${props}&languages=${langs}&sitefilter=enwiki`;
    const json = JSON.parse(await getText(url, { accept: 'application/json', host: 'www.wikidata.org' }));
    Object.assign(out, json.entities ?? {});
  }
  return out;
}

/** Wikipedia parse API: returns wikitext of a page. */
export async function wikitext(page) {
  const url = `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(page)}&prop=wikitext&format=json&redirects=1`;
  const json = JSON.parse(await getText(url, { accept: 'application/json', host: 'en.wikipedia.org' }));
  if (json.error) throw new Error(`Wikipedia ${page}: ${json.error.info}`);
  return json.parse.wikitext['*'];
}

/** Resolve English Wikipedia page titles to Wikidata QIDs (batches of 50, follows redirects). */
export async function titlesToQids(titles) {
  const out = {};
  const uniq = [...new Set(titles)];
  for (let i = 0; i < uniq.length; i += 50) {
    const chunk = uniq.slice(i, i + 50);
    const url = `https://en.wikipedia.org/w/api.php?action=query&format=json&prop=pageprops&redirects=1&ppprop=wikibase_item&titles=${encodeURIComponent(chunk.join('|'))}`;
    const json = JSON.parse(await getText(url, { accept: 'application/json', host: 'en.wikipedia.org' }));
    const q = json.query ?? {};
    const redirects = Object.fromEntries((q.redirects ?? []).map((r) => [r.from, r.to]));
    const pages = Object.values(q.pages ?? {});
    const byTitle = Object.fromEntries(pages.map((p) => [p.title, p.pageprops?.wikibase_item ?? null]));
    for (const t of chunk) {
      const target = redirects[t] ?? t;
      out[t] = byTitle[target] ?? null;
    }
  }
  return out;
}

/** Politely sleeps between Wikidata calls that bypass the helpers. */
export const log = (...a) => console.log(...a);
