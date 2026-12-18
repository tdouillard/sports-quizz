/* Season rosters from Wikipedia "<season> <franchise name> season" pages (the "Roster" section lists
   {{player2}} entries with first/last names). Gives every player's seasons with each franchise, which the
   Wikidata membership dates cannot (only ~1 in 4 players has dated memberships).
   Output: .cache/rosters.json = { "<teamId>|<seasonEnd>": ["First Last", ...] | null } ; null = no page / no roster. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { wikitext, OUT, CACHE, log } from './lib.js';
import { sections } from './wikitext.js';
import { SEASON_NAMES } from './teams-meta.js';

const OUTFILE = join(CACHE, 'rosters.json');
const NAMEFILE = join(CACHE, 'roster-names.json'); // key → franchise name the page was fetched under
const teams = JSON.parse(readFileSync(join(OUT, 'teams.json'), 'utf8'));
const lineage = JSON.parse(readFileSync(join(CACHE, 'team-names.json'), 'utf8'));

/** Franchise names per season: lineage nodes with their years; the current name covers the years after the last node. */
export function seasonSlots() {
  const slots = [];
  for (const t of teams) {
    const nodes = lineage.filter((n) => n.id === t.id && n.from !== null && n.to !== null).sort((a, b) => a.from - b.from);
    const first = nodes.length ? nodes[0].from : t.founded;
    const lastTo = nodes.length ? Math.max(...nodes.map((n) => n.to)) : first;
    const ov = SEASON_NAMES[t.id];
    for (let y = Math.max(first, 1947); y <= 2026; y++) {
      const node = nodes.find((n) => y >= n.from && y <= n.to + 1);
      let name = node?.name;
      if (!ov) {
        if (!name && y > lastTo + 1 && t.active) name = t.name;
        if (!name && y >= first && !nodes.length && t.active) name = t.name;
        if (!name && !t.active && y <= lastTo + 1 && nodes.length) name = nodes[nodes.length - 1].name;
      }
      const range = ov?.find(([a, b]) => y >= a && y <= b);
      if (range) name = range[2];
      if (name) slots.push({ teamId: t.id, year: y, name });
    }
  }
  return slots;
}

export function seasonTitle(name, year) {
  return `${year - 1}–${String(year).slice(2)} ${name} season`;
}
/** Alternative title form used by some pages ("1999–2000 Atlanta Hawks season"). */
export function seasonTitleLong(name, year) {
  return `${year - 1}–${year} ${name} season`;
}

/** Parse the roster names from a season page's wikitext. */
export function rosterNames(wt) {
  const roster = sections(wt).find((s) => /^Roster$/i.test(s.title));
  if (!roster) return null;
  const names = [];
  for (const m of roster.text.matchAll(/\{\{\s*player2\s*\|([^}]*)\}\}/gi)) {
    const p = Object.fromEntries(m[1].split('|').map((x) => x.split('=').map((y) => y.trim())).filter((a) => a.length === 2));
    const name = `${p.first ?? ''} ${p.last ?? ''}`.replace(/\[\[|\]\]/g, '').trim();
    if (name) names.push(name);
  }
  return names;
}

/** Fetch (cached) every season page; resolves to { key: names | null }. */
export async function fetchRosters({ limit = Infinity, quiet = false } = {}) {
  const store = existsSync(OUTFILE) ? JSON.parse(readFileSync(OUTFILE, 'utf8')) : {};
  const usedName = existsSync(NAMEFILE) ? JSON.parse(readFileSync(NAMEFILE, 'utf8')) : {};
  const slots = seasonSlots().slice(0, limit);
  // first run with the name file: cached pages of franchises without season-name overrides keep their name
  if (!existsSync(NAMEFILE)) for (const s of slots) {
    const k = `${s.teamId}|${s.year}`;
    if (k in store && !SEASON_NAMES[s.teamId]) usedName[k] = s.name;
  }
  // drop entries no longer in the season plan, and entries fetched under another franchise name
  const valid = new Set(slots.map((s) => `${s.teamId}|${s.year}`));
  for (const k of Object.keys(store)) if (!valid.has(k)) { delete store[k]; delete usedName[k]; }
  let done = 0, missing = 0;
  for (const s of slots) {
    const key = `${s.teamId}|${s.year}`;
    if (key in store && usedName[key] === s.name) continue;
    delete store[key];
    // "page doesn't exist" → try the long title; other errors (network) are not cached
    const fetchPage = async (title) => {
      try { return await wikitext(title); } catch (e) { if (/doesn't exist/.test(e.message)) return null; throw e; }
    };
    let wt = await fetchPage(seasonTitle(s.name, s.year));
    if (wt === null) wt = await fetchPage(seasonTitleLong(s.name, s.year));
    store[key] = wt === null ? null : rosterNames(wt);
    usedName[key] = s.name;
    if (!store[key]) missing++;
    done++;
    if (done % 100 === 0) {
      writeFileSync(OUTFILE, JSON.stringify(store));
  writeFileSync(NAMEFILE, JSON.stringify(usedName));
      if (!quiet) log(`  rosters: ${done} fetched, ${missing} without page/roster`);
    }
  }
  writeFileSync(OUTFILE, JSON.stringify(store));
  writeFileSync(NAMEFILE, JSON.stringify(usedName));
  return store;
}

// CLI: node scripts/data/nba/rosters.js   (fetches every missing season page; safe to interrupt and rerun)
if (process.argv[1] && process.argv[1].endsWith('rosters.js')) {
  const t = Date.now();
  const store = await fetchRosters();
  const vals = Object.values(store);
  log(`rosters: ${vals.length} team-seasons, ${vals.filter(Boolean).length} with a roster, ${vals.filter((v) => v === null).length} without page/roster, in ${((Date.now() - t) / 1000).toFixed(0)} s`);
}
