/* Olympics dataset builder. Usage: node scripts/data/olympics/build.js [--refresh]
   Reads Wikipedia / Wikidata (cached under .cache/), writes data/olympics/{teams,players,lists,editions}.json. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostRows, placeCoords, countryRows, athleteRows, athleteRowsNoLabel, iocAliases, itemCoords, listPages, listWikitext, resolveTitles } from './sources.js';
import { parseMedalistPage } from './lib/wikitext.js';
import { canonNoc, setAliases, SPORT_SLUG, POPULAR_SPORTS, TEAM_OVERRIDES, DEFUNCT, HOST_COUNTRY } from './config.js';
import { buildLists } from './lists.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const OUT = join(ROOT, 'data', 'olympics');
const log = (...a) => console.log('[olympics]', ...a);
const MAX_PLAYERS = 5000;

setAliases(await iocAliases());

/* ---------- 1. Editions: host city of each Games (Wikipedia host table) ----------
   City = the host city as the table names it (venues are never used); coordinates = the city item's P625
   (walking up P131 only when the city has none); country = the ISO code of the country at the time. */
const hosts = await hostRows();
const hostQid = await resolveTitles(hosts.flatMap((h) => h.cityTitles));
const editions = new Map(); // id → edition
for (const h of hosts) {
  const id = `${h.year}-${h.season}`;
  const country = HOST_COUNTRY[h.country] ?? null;
  if (!country) log('no ISO for host country', JSON.stringify(h.country), id);
  const qid = hostQid.get(h.cityTitles[0]);
  const place = qid ? await placeCoords(qid) : null;
  if (!place) log('no coordinates for host city', h.city, id);
  editions.set(id, { id, year: h.year, season: h.season, city: h.city, country, lat: place?.lat ?? null, lng: place?.lng ?? null });
}
log('editions from the host table:', editions.size);

/* ---------- 2. Countries / NOCs (Wikidata P984 + overrides) ---------- */
const countryByCode = new Map();
for (const r of await countryRows()) {
  if (/ at the /.test(r.cl)) continue; // "Republic of China at the 1972 Summer Olympics" is not a country
  const c = countryByCode.get(r.code) ?? { code: r.code, label: r.cl, iso: null, capital: null, lat: null, lng: null, continent: null, hex: new Set() };
  c.iso ??= r.iso ? r.iso.toLowerCase() : null;
  if (!c.capital && r.capL) { c.capital = r.capL; c.lat = r.capLat ? +(+r.capLat).toFixed(3) : null; c.lng = r.capLng ? +(+r.capLng).toFixed(3) : null; }
  if (r.cont) c.continent ??= r.cont;
  if (r.hex) c.hex.add(r.hex.replace('#', '').toUpperCase());
  countryByCode.set(r.code, c);
}

/* ---------- 3. Medallist pages (Wikipedia) → records ---------- */
const pages = await listPages();
log('medallist list pages:', pages.length);
const records = [];
const pageLog = [];
for (const p of pages) {
  const m = p.title.match(/^List of Olympic medalists in (.+?)(?: \((men|women)\))?$/);
  const sportKey = m[1].replace(/ \((men|women)\)$/, '');
  const sport = SPORT_SLUG[sportKey] ?? sportKey.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const sex = m[2] === 'women' ? "Women's" : m[2] === 'men' ? "Men's" : null;
  const wt = await listWikitext(p.title);
  if (!wt) { pageLog.push(`${p.title}: missing`); continue; }
  const recs = parseMedalistPage(wt, { season: p.season, sex });
  for (const r of recs) records.push({ ...r, sport });
  pageLog.push(`${p.title.replace('List of Olympic medalists in ', '')}: ${recs.length}`);
}
log('parsed medal slots:', records.length);

/* ---------- 4. Attach editions, canonical NOCs, drop unknowns ---------- */
const dropped = { edition: 0, noc: 0, unresolved: 0, nonhuman: 0 };
const droppedCodes = new Map();
const honourRows = []; // { title, qid?, noc, year, edition, event, kind, sport }
for (const r of records) {
  const edId = `${r.year}-${r.season}`;
  if (!editions.has(edId)) { dropped.edition++; continue; }
  const kind = r.position; // gold | silver | bronze
  const event = /^(men's|women's|mixed)/i.test(r.event) || !r.sex ? r.event : `${r.sex} ${r.event}`;
  for (const person of r.people) {
    const noc = person.noc ? canonNoc(person.noc, r.year) : null;
    if (!noc || !countryByCode.has(noc) && !TEAM_OVERRIDES[noc]) { dropped.noc++; droppedCodes.set(person.noc, (droppedCodes.get(person.noc) ?? 0) + 1); continue; }
    honourRows.push({ title: person.title, display: person.display, noc, year: r.year, season: r.season, edition: edId, event, kind, sport: r.sport });
  }
}
log('honour rows:', honourRows.length, 'dropped:', JSON.stringify(dropped), 'codes:', JSON.stringify([...droppedCodes].sort((a, b) => b[1] - a[1]).slice(0, 25)));

/* ---------- 5. Athletes → Wikidata QIDs → facts ---------- */
const qidOf = await resolveTitles([...new Set(honourRows.map((h) => h.title))]);
const athletes = new Map(); // qid → { qid, honours[], sports:Set, nocs:Map, display }
for (const h of honourRows) {
  const qid = qidOf.get(h.title);
  if (!qid) { dropped.unresolved++; continue; }
  const a = athletes.get(qid) ?? { qid, display: h.display, honours: [], sports: new Set(), nocs: new Map() };
  a.honours.push(h);
  a.sports.add(h.sport);
  a.nocs.set(h.noc, (a.nocs.get(h.noc) ?? 0) + 1);
  athletes.set(qid, a);
}
log('distinct resolvable athlete QIDs:', athletes.size, 'unresolved honour rows:', dropped.unresolved);

const qids = [...athletes.keys()];
const facts = new Map(); // qid → { name, aliases:Set, dob, prec, height, sitelinks }
for (let i = 0; i < qids.length; i += 150) {
  for (const r of await athleteRows(qids.slice(i, i + 150))) {
    const qid = r.a.split('/').pop();
    const f = facts.get(qid) ?? { name: r.al, aliases: new Set(), dob: null, prec: 0, height: null, sitelinks: 0 };
    if (r.alias) f.aliases.add(r.alias);
    if (r.dob && (+r.prec || 0) >= f.prec) { f.dob = r.dob; f.prec = +r.prec || 0; }
    if (r.h) { const h = +r.h; const cm = h < 3 ? Math.round(h * 100) : Math.round(h); if (!f.height || cm > f.height) f.height = cm; }
    if (r.sl) f.sitelinks = Math.max(f.sitelinks, +r.sl);
    facts.set(qid, f);
  }
}
// Humans without an English label have no row above: fetch them without the label requirement.
const unlabelled = qids.filter((q) => !facts.has(q));
for (let i = 0; i < unlabelled.length; i += 150) {
  for (const r of await athleteRowsNoLabel(unlabelled.slice(i, i + 150))) {
    const qid = r.a.split('/').pop();
    const f = facts.get(qid) ?? { name: null, aliases: new Set(), dob: null, prec: 0, height: null, sitelinks: 0 };
    if (r.alias) f.aliases.add(r.alias);
    if (r.dob && (+r.prec || 0) >= f.prec) { f.dob = r.dob; f.prec = +r.prec || 0; }
    if (r.h) { const h = +r.h; const cm = h < 3 ? Math.round(h * 100) : Math.round(h); if (!f.height || cm > f.height) f.height = cm; }
    if (r.sl) f.sitelinks = Math.max(f.sitelinks, +r.sl);
    facts.set(qid, f);
  }
}
for (const qid of qids) {
  if (!facts.has(qid)) { athletes.delete(qid); dropped.nonhuman++; continue; }
  const f = facts.get(qid);
  if (!f.name) f.name = athletes.get(qid)?.display ?? null;
  if (!f.name) { athletes.delete(qid); dropped.nonhuman++; facts.delete(qid); }
}
log('athletes that are humans with Wikidata facts:', athletes.size, 'non-human dropped:', dropped.nonhuman);

/* ---------- 6. Scoring, fame and selection ---------- */
const scored = [...athletes.values()].map((a) => {
  const f = facts.get(a.qid);
  const golds = a.honours.filter((h) => h.kind === 'gold').length;
  // notability: Wikipedia language editions (sitelinks) plus medal weight, golds counting most
  const score = Math.log10(1 + f.sitelinks) * 20 + golds * 4 + (a.honours.length - golds) * 2;
  return { ...a, f, golds, score };
});
scored.sort((x, y) => x.score - y.score);

const pool = scored.filter((a) => {
  if (a.honours.length >= 2) return true;
  if (a.golds >= 1 && [...a.sports].some((s) => POPULAR_SPORTS.has(s))) return true;
  return a.f.sitelinks >= 60;
});
pool.sort((x, y) => y.score - x.score);
const selected = pool.slice(0, MAX_PLAYERS);
// fame by rank within the published set, piecewise-linear through fixed knots:
// rank 0 → 100, 50 → 85, 250 → 70 (top ~250 ≥ 70), 700 → 50 (top ~700 ≥ 50), 2000 → 25, 5000 → 0.
const KNOTS = [[0, 100], [50, 85], [250, 70], [700, 50], [2000, 25], [5000, 0]];
const fameAt = (r) => {
  for (let k = 1; k < KNOTS.length; k++) {
    if (r <= KNOTS[k][0]) {
      const [r0, f0] = KNOTS[k - 1], [r1, f1] = KNOTS[k];
      return Math.round(f0 + ((f1 - f0) * (r - r0)) / (r1 - r0));
    }
  }
  return 0;
};
pool.forEach((a, rank) => { a.rank = rank; });
selected.forEach((a) => { a.fame = fameAt(a.rank); });
log('selected athletes:', selected.length, `(pool ${pool.length})`);

/* ---------- 7. Teams ---------- */
const teamCodes = new Set(honourRows.map((h) => canonNoc(h.noc, h.year)));
const CONTINENT = [['Europe', 'eu'], ['Asia', 'as'], ['Africa', 'af'], ['America', 'am'], ['Oceania', 'oc'], ['Australia', 'oc']];
const contCode = (label) => (CONTINENT.find(([k]) => label?.includes(k)) ?? [null, 'eu'])[1];
const PALETTE = [['#1F3A93', '#FFFFFF'], ['#C8102E', '#FFFFFF'], ['#006747', '#FFFFFF'], ['#003DA5', '#FFFFFF'], ['#FFD100', '#000000'], ['#1B1B1B', '#FFFFFF'], ['#E4002B', '#FFFFFF'], ['#00843D', '#FFFFFF'], ['#FFFFFF', '#1B1B1B'], ['#FF8200', '#000000']];
function luminance(hex) {
  const c = [0, 2, 4].map((i) => parseInt(hex.slice(i + 1, i + 3), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
function colours(hexes, idx) {
  const cols = [...hexes].map((h) => '#' + h);
  if (cols.length >= 2) {
    // background = first flag colour; text = the first other flag colour if readable, else black/white.
    const bg = cols[0];
    const txt = cols.slice(1).find((c) => contrast(bg, c) >= 4.5) ?? (contrast(bg, '#FFFFFF') >= contrast(bg, '#000000') ? '#FFFFFF' : '#000000');
    if (contrast(bg, txt) >= 4.5) return [bg, txt];
  }
  const [bg, txt] = PALETTE[idx % PALETTE.length];
  return [bg, txt];
}
// capital of a country by ISO code, for teams (e.g. ROC → Taiwan) whose own item has no coordinates
const isoCapital = new Map();
for (const c of countryByCode.values()) if (c.iso && c.lat != null && !isoCapital.has(c.iso)) isoCapital.set(c.iso, c);
// teams with their own Wikidata item for coordinates (Hong Kong)
const itemPlace = new Map();
for (const [code, o] of Object.entries(TEAM_OVERRIDES)) {
  if (o.qid && teamCodes.has(code)) { const pl = await itemCoords(o.qid); if (pl) itemPlace.set(code, pl); }
}
const teams = new Map();
let colourIdx = 0;
for (const code of [...teamCodes].sort()) {
  const c = countryByCode.get(code) ?? {};
  const o = TEAM_OVERRIDES[code] ?? {};
  const iso = (o.iso ?? c.iso ?? null)?.toLowerCase();
  if (!iso || iso.length !== 2) { log('no ISO code for team', code); continue; }
  teams.set(code, {
    id: `oly-${code.toLowerCase()}`,
    name: o.name ?? c.label ?? code,
    short: code,
    aliases: [...new Set([...(o.aliases ?? []), ...(c.label && c.label !== (o.name ?? c.label) ? [c.label] : [])])],
    country: iso,
    city: o.city ?? c.capital ?? isoCapital.get(iso)?.capital ?? '',
    lat: itemPlace.get(code)?.lat ?? c.lat ?? isoCapital.get(iso)?.lat ?? null,
    lng: itemPlace.get(code)?.lng ?? c.lng ?? isoCapital.get(iso)?.lng ?? null,
    colours: colours(c.hex ?? [], colourIdx++),
    league: 'oly',
    group: contCode(c.continent),
    active: !DEFUNCT.has(code),
    ...(o.tags ? { tags: o.tags } : {}),
  });
}
for (const t of teams.values()) {
  if (t.lat == null) log('no coordinates for team', t.id, t.city);
}
const teamOf = (code, year) => teams.get(canonNoc(code, year))?.id ?? null;

/* ---------- 8. Players ---------- */
const slugify = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const usedIds = new Set();
const players = [];
for (const a of selected) {
  const f = a.f;
  let id = 'oly-' + slugify(f.name);
  if (usedIds.has(id)) id = `${id}-${(f.dob ?? a.qid).toString().slice(0, 4)}`;
  if (usedIds.has(id)) id = `${id}-${a.qid.toLowerCase()}`;
  usedIds.add(id);

  const honours = a.honours
    .map((h) => ({ kind: h.kind, year: h.year, edition: h.edition, event: h.event }))
    .filter((h, i, arr) => arr.findIndex((x) => x.kind === h.kind && x.edition === h.edition && x.event === h.event) === i)
    .sort((x, y) => x.year - y.year || (x.kind > y.kind ? 1 : -1));
  const stintsMap = new Map();
  for (const h of a.honours) {
    const tid = teamOf(h.noc, h.year);
    if (!tid) continue;
    const s = stintsMap.get(tid) ?? { teamId: tid, from: h.year, to: h.year };
    s.from = Math.min(s.from, h.year); s.to = Math.max(s.to, h.year);
    stintsMap.set(tid, s);
  }
  const stints = [...stintsMap.values()].sort((x, y) => x.from - y.from);
  const natCount = new Map();
  for (const h of a.honours) {
    const iso = teams.get(canonNoc(h.noc, h.year))?.country;
    if (iso) natCount.set(iso, (natCount.get(iso) ?? 0) + 1);
  }
  const natUnique = [...natCount.entries()].sort((x, y) => y[1] - x[1]).map(([iso]) => iso);
  if (!natUnique.length) continue;
  const events = [...new Set(a.honours.map((h) => h.event))];
  const seasons = new Set(a.honours.map((h) => h.season));
  const born = f.dob ? (f.prec >= 11 ? f.dob.slice(0, 10) : f.dob.slice(0, 4)) : null;
  const aliases = [...f.aliases].filter((x) => x !== f.name && x.length > 1).slice(0, 4);
  const surnameDisplay = a.display && a.display !== f.name ? [a.display] : [];
  const player = {
    id,
    name: f.name,
    aliases: [...new Set([...aliases, ...surnameDisplay])].filter((x) => x !== f.name),
    fame: a.fame,
    nationality: natUnique,
    born,
    positions: [...a.sports].sort(),
    ...(f.height ? { heightCm: f.height } : {}),
    stints,
    honours,
    stats: { medals: honours.length, golds: honours.filter((h) => h.kind === 'gold').length },
    extra: { events, season: seasons.size > 1 ? 'both' : [...seasons][0] },
  };
  players.push(player);
}
players.sort((x, y) => y.fame - x.fame || x.name.localeCompare(y.name));

/* ---------- 9. Editions, teams, players, lists ---------- */
// Still no country (1928 Amsterdam): take the ISO of the nearest country capital to the host coordinates.
for (const e of editions.values()) {
  if (e.country || e.lat == null) continue;
  let best = null;
  for (const [code, c] of countryByCode) {
    const iso = (c.iso ?? TEAM_OVERRIDES[code]?.iso ?? null);
    if (!iso || c.lat == null) continue;
    const d = (c.lat - e.lat) ** 2 + ((c.lng - e.lng) * Math.cos((e.lat * Math.PI) / 180)) ** 2;
    if (!best || d < best.d) best = { d, iso };
  }
  if (best) e.country = best.iso;
}

// Keep only Games with medal data (cancelled Games and stray Wikidata items have none).
const usedEditions = new Set(honourRows.map((h) => h.edition));
const editionList = [...editions.values()].filter((e) => e.year !== 1906 && usedEditions.has(e.id)).sort((x, y) => x.year - y.year || (x.season > y.season ? 1 : -1));
log('editions with medal data:', editionList.length, 'Wikidata items without medal data:', [...editions.keys()].filter((k) => !usedEditions.has(k)).join(', '));
const teamList = [...teams.values()].sort((x, y) => x.id.localeCompare(y.id));
const lists = await buildLists({ editions: editionList, records, honourRows, teams, teamOf, qidOf, facts, athletes: selected });

const write = (name, data) => {
  mkdirSync(OUT, { recursive: true });
  const body = JSON.stringify(data);
  writeFileSync(join(OUT, name), body);
  log(`wrote ${name}: ${data.length} items, ${(body.length / 1024 / 1024).toFixed(2)} MB`);
};
write('editions.json', editionList);
write('teams.json', teamList);
write('players.json', players);
write('lists.json', lists);
log('famous (fame ≥ 70):', players.filter((p) => p.fame >= 70).length);
log('pages:\n' + pageLog.join('\n'));
