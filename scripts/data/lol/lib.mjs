// Shared helpers for the LoL pipeline: cached, throttled HTTP to Leaguepedia (Cargo), Data Dragon, Wikipedia.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
// (cargoAll also caches per page: <key>.p<offset>.json)
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const CACHE = join(HERE, '.cache');
export const OUT = join(HERE, '..', '..', '..', 'data', 'lol');
export const UA = 'daily-games-data/0.1 (https://github.com/tdouillard/daily-games)';
export const LP_API = 'https://lol.fandom.com/api.php';
const DELAY_MS = 1500;
let lastCall = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(CACHE, { recursive: true });

async function throttledGet(url, tries = 5) {
  for (let attempt = 1; ; attempt++) {
    const wait = lastCall + DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      const text = await res.text();
      const ratelimited = res.status === 429 || /ratelimited/i.test(text.slice(0, 300));
      if (res.ok && !ratelimited) return JSON.parse(text);
      throw new Error(`HTTP ${res.status} ${text.slice(0, 120)}`);
    } catch (e) {
      if (attempt >= tries) throw new Error(`${url.slice(0, 160)} failed: ${e.message}`);
      const back = 5000 * 2 ** (attempt - 1);
      console.warn(`  retry ${attempt} in ${back / 1000}s (${e.message.slice(0, 80)})`);
      await sleep(back);
    }
  }
}

/** Cached Cargo query over all pages. `key` names the cache file. */
export async function cargoAll(key, { tables, fields, where = '', join: joinOn = '', group_by = '', order_by = '' }) {
  const file = join(CACHE, `${key}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    // Each page is cached separately, so an interrupted run resumes where it stopped.
    const pageFile = join(CACHE, `${key}.p${offset}.json`);
    let page;
    if (existsSync(pageFile)) page = JSON.parse(readFileSync(pageFile, 'utf8'));
    else {
      const p = new URLSearchParams({ action: 'cargoquery', format: 'json', limit: '500', offset: String(offset), tables, fields });
      if (where) p.set('where', where);
      if (joinOn) p.set('join_on', joinOn);
      if (group_by) p.set('group_by', group_by);
      if (order_by) p.set('order_by', order_by);
      const json = await throttledGet(`${LP_API}?${p}`);
      if (json.error) throw new Error(`${key}: ${json.error.info}`);
      page = json.cargoquery.map((r) => r.title);
      writeFileSync(pageFile, JSON.stringify(page));
    }
    rows.push(...page);
    process.stdout.write(`\r  ${key}: ${rows.length} rows`);
    if (page.length < 500) break;
  }
  process.stdout.write('\n');
  writeFileSync(file, JSON.stringify(rows));
  return rows;
}

/** Cached generic GET of a JSON URL. */
export async function cachedJson(key, url) {
  const file = join(CACHE, `${key}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const json = await throttledGet(url);
  writeFileSync(file, JSON.stringify(json));
  return json;
}

export const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

// ---- Tournament classification -------------------------------------------------
// Returns { kind: 'worlds'|'msi'|'regional', code } for tournaments in scope, else null.
// Regional codes follow the schema's league field (lck, lpl, lec, lcs, lcp, pcs, lms, vcs, cblol, ljl, lla).
const REGIONAL = [
  [/^(LoL Champions Korea|LoL The Champions|OGN)$/, 'lck'],
  [/^Tencent LoL Pro League$/, 'lpl'],
  [/^(Europe League Championship Series|LoL EMEA Championship)$/, 'lec'],
  [/^(North America League Championship Series|League of Legends Championship Series)$/, 'lcs'],
  [/^Pacific Championship Series$/, 'pcs'],
  [/^League of Legends Championship Pacific$/, 'lcp'],
  [/^LoL Master Series$/, 'lms'],
  [/^Vietnam Championship Series$/, 'vcs'],
  [/^Circuit Brazilian League of Legends$/, 'cblol'],
  [/^LoL Japan League$/, 'ljl'],
  [/^Liga Latinoam[ée]rica( Norte)?$/, 'lla'],
];
export function classify(t) {
  if (!t.Year || +t.Year < 2011) return null;
  const page = t.OverviewPage ?? '';
  if (t.League === 'World Championship' && t.Region === 'International' &&
      /^(\d{4} Season World Championship(\/Main Event)?|Season \d+ World Championship)$/.test(page)) return { kind: 'worlds', code: 'worlds' };
  if (t.League === 'Mid-Season Invitational' && t.Region === 'International' &&
      /^\d{4} Mid-Season Invitational(\/Main Event)?$/.test(page)) return { kind: 'msi', code: 'msi' };
  if (t.TournamentLevel !== 'Primary' || t.IsQualifier === '1') return null;
  if (/Qualif|Promotion|Relegation|Showmatch|Academy|Challenger|Cup\b/i.test(t.Name ?? '')) return null;
  for (const [re, code] of REGIONAL) if (re.test(t.League ?? '')) return { kind: 'regional', code };
  return null;
}
export const sqlQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;
export const orPages = (pages) => pages.map((p) => `OverviewPage=${sqlQuote(p)}`).join(' OR ');
