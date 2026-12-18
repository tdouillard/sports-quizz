/* Every network read of the Olympics pipeline, as cached functions. Sources:
   - Wikidata SPARQL (CC0): Games editions, IOC country codes (P984), athletes' birth date / height / sitelinks.
   - English Wikipedia (CC BY-SA 4.0): per-sport medallist lists, their {{Olympic medalists in …}} templates,
     per-Games medal tables, the "multiple medallists" list; title → QID through pageprops. */
import { sparql, wikitext, categoryMembers, titlesToQids, sleep } from './lib/http.js';
import { CATEGORIES, SKIP_PAGES } from './config.js';

const PFX = `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> PREFIX p: <http://www.wikidata.org/prop/>
PREFIX psv: <http://www.wikidata.org/prop/statement/value/> PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX geof: <http://www.opengis.net/def/function/geosparql/> PREFIX skos: <http://www.w3.org/2004/02/skos/core#>`;

/** Summer and Winter Games editions (class items "Summer/Winter Olympic Games edition"). */
export function editionRows() {
  return sparql(`${PFX}
SELECT ?e ?el ?city ?cityL ?lat ?lng ?iso ?cityIso WHERE {
  VALUES ?cls { wd:Q135976384 wd:Q137592217 }
  ?e wdt:P31 ?cls ; rdfs:label ?el . FILTER(lang(?el) = 'en')
  OPTIONAL { ?e wdt:P276 ?city . ?city rdfs:label ?cityL . FILTER(lang(?cityL) = 'en')
             OPTIONAL { ?city p:P625/psv:P625 ?v . ?v wikibase:geoLatitude ?lat ; wikibase:geoLongitude ?lng }
             OPTIONAL { ?city wdt:P17 ?cc . ?cc wdt:P297 ?cityIso } }
  OPTIONAL { ?e wdt:P17 ?ctry . ?ctry wdt:P297 ?iso }
}`);
}

/** Countries and historic states that carry an IOC code (P984): ISO, capital, continent, flag colours. */
export function countryRows() {
  return sparql(`${PFX}
SELECT ?c ?code ?cl ?iso ?capL ?capLat ?capLng ?cont ?hex WHERE {
  ?c wdt:P984 ?code ; rdfs:label ?cl . FILTER(lang(?cl) = 'en')
  OPTIONAL { ?c wdt:P297 ?iso }
  OPTIONAL { ?c wdt:P36 ?cap . ?cap rdfs:label ?capL . FILTER(lang(?capL) = 'en')
             OPTIONAL { ?cap p:P625/psv:P625 ?v . ?v wikibase:geoLatitude ?capLat ; wikibase:geoLongitude ?capLng } }
  OPTIONAL { ?c wdt:P30 ?ct . ?ct rdfs:label ?cont . FILTER(lang(?cont) = 'en') }
  OPTIONAL { ?c wdt:P462 ?col . ?col wdt:P465 ?hex }
}`);
}

/** Facts for a batch of athlete QIDs (only humans). One row per (alias, birth statement, height). */
export function athleteRows(qids) {
  const values = qids.map((q) => `wd:${q}`).join(' ');
  return sparql(`${PFX}
SELECT ?a ?al ?alias ?dob ?prec ?h ?sl WHERE {
  VALUES ?a { ${values} }
  ?a wdt:P31 wd:Q5 ; rdfs:label ?al . FILTER(lang(?al) = 'en')
  OPTIONAL { ?a skos:altLabel ?alias . FILTER(lang(?alias) = 'en') }
  OPTIONAL { ?a p:P569 ?st . ?st psv:P569 ?dv . ?dv wikibase:timeValue ?dob ; wikibase:timePrecision ?prec . }
  OPTIONAL { ?a wdt:P2048 ?h }
  OPTIONAL { ?a wikibase:sitelinks ?sl }
}`);
}

/**
 * Host cities of every Games from Wikipedia's "List of Olympic Games host cities" table. One row per Games
 * (Summer and Winter may share a year); a row without a year cell continues the year above. Returns
 * [{ year, season, city (display text), cityTitles [], country (historic name as printed) }].
 */
export async function hostRows() {
  const { stripNoise, splitTop } = await import('./lib/wikitext.js');
  const wt = stripNoise((await wikitext('List of Olympic Games host cities')) ?? '');
  const lines = wt.split('\n');
  const start = lines.findIndex((l) => l.startsWith('{| class="wikitable sortable plainrowheaders'));
  const end = lines.findIndex((l, i) => i > start && l.startsWith('|}'));
  const rows = [];
  let cur = [];
  for (const l of lines.slice(start + 1, end)) {
    if (l.startsWith('|-')) { if (cur.length) rows.push(cur); cur = []; continue; }
    cur.push(l);
  }
  if (cur.length) rows.push(cur);
  const out = [];
  let year = null;
  for (const r of rows) {
    const text = r.join('\n');
    const cells = text.split(/\n(?=[|!])/).map((c) => c.trim());
    const yearM = text.match(/^\|(?:[^\n|]*\|)?\s*(\d{4})\s*$/m); // a cell holding only the year, with optional attributes
    if (yearM) year = +yearM[1];
    const winterCell = cells.find((c) => /Winter Olympics/.test(c) && !/N\/a/.test(c));
    const summerCell = cells.find((c) => /Summer Olympics/.test(c));
    const season = winterCell ? 'winter' : summerCell ? 'summer' : null;
    const cityCell = cells.find((c) => c.startsWith('!')) ?? '';
    const links = [...cityCell.matchAll(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g)];
    if (!season || !links.length || year == null) continue;
    const flag = text.match(/\{\{flag\|([^}|]+)/);
    const id = `${year}-${season}`;
    out.push({
      year,
      season,
      // display name = the host city as the table links it; a Games hosted by two cities is listed as one name
      city: CITY_DISPLAY[id] ?? (links[0][2] ?? links[0][1]).replace(/<[^>]+>/g, ''),
      cityTitles: links.map((m) => normalizeTitle(m[1])),
      country: flag ? flag[1].trim() : null,
    });
  }
  // rows whose flag is missing (e.g. Los Angeles 1932): take the country printed for the same city elsewhere
  for (const h of out) {
    if (h.country) continue;
    h.country = out.find((o) => o.country && o.cityTitles[0] === h.cityTitles[0])?.country ?? null;
  }
  return out;
}

/** Display names for Games whose host is two cities (the table lists both). */
const CITY_DISPLAY = { '2026-winter': "Milan–Cortina d'Ampezzo" };

const normalizeTitle = (t) => t.replace(/#.*$/, '').replace(/_/g, ' ').trim();

/** Coordinates of a place: its own P625, else the nearest containing place (P131 chain) that has one. */
export async function placeCoords(qid) {
  const own = await itemCoords(qid);
  if (own) return own;
  const rows = await sparql(`${PFX}
SELECT ?lat ?lng WHERE { wd:${qid} wdt:P131+ ?place . ?place p:P625/psv:P625 ?v . ?v wikibase:geoLatitude ?lat ; wikibase:geoLongitude ?lng } LIMIT 1`);
  return rows[0] ? { lat: +(+rows[0].lat).toFixed(3), lng: +(+rows[0].lng).toFixed(3) } : null;
}

/** Coordinates of one Wikidata item (for teams whose territory has no capital in Wikidata). */
export async function itemCoords(qid) {
  const rows = await sparql(`${PFX}
SELECT ?lat ?lng WHERE { wd:${qid} p:P625/psv:P625 ?v . ?v wikibase:geoLatitude ?lat ; wikibase:geoLongitude ?lng } LIMIT 1`);
  return rows[0] ? { lat: +(+rows[0].lat).toFixed(3), lng: +(+rows[0].lng).toFixed(3) } : null;
}

/** Same facts for humans without an English label (the Wikipedia title is then used as the name). */
export function athleteRowsNoLabel(qids) {
  const values = qids.map((q) => `wd:${q}`).join(' ');
  return sparql(`${PFX}
SELECT ?a ?al ?alias ?dob ?prec ?h ?sl WHERE {
  VALUES ?a { ${values} }
  ?a wdt:P31 wd:Q5 .
  OPTIONAL { ?a rdfs:label ?al . FILTER(lang(?al) = 'en') }
  OPTIONAL { ?a skos:altLabel ?alias . FILTER(lang(?alias) = 'en') }
  OPTIONAL { ?a p:P569 ?st . ?st psv:P569 ?dv . ?dv wikibase:timeValue ?dob ; wikibase:timePrecision ?prec . }
  OPTIONAL { ?a wdt:P2048 ?h }
  OPTIONAL { ?a wikibase:sitelinks ?sl }
}`);
}

/**
 * Alternative IOC codes (e.g. ROM for Romania, TRI for Trinidad and Tobago) from Wikipedia's "List of IOC
 * country codes" ("Other codes used" column). Returns Map(altCode → currentCode). Codes that are themselves
 * a row code are never aliased (GER stays Germany).
 */
export async function iocAliases() {
  const wt = (await wikitext('List of IOC country codes')) ?? '';
  const rowCodes = new Set([...wt.matchAll(/\{\{mono\|([A-Z]{3})\}\}/g)].map((m) => m[1]));
  const map = new Map();
  for (const line of wt.split('\n')) {
    const cells = line.split('||'); // cells: [code, flag, other codes, link]
    const m = cells[0].match(/^\|\s*\{\{mono\|([A-Z]{3})\}\}\s*$/);
    if (!m || cells.length < 3) continue;
    const code = m[1];
    for (const alt of cells[2].matchAll(/\b([A-Z]{3})\b/g)) {
      if (!rowCodes.has(alt[1]) && alt[1] !== code) map.set(alt[1], code);
    }
  }
  return map;
}

/** Wikipedia list pages for every sport (with the season of the category they come from). */
export async function listPages() {
  const out = [];
  for (const { cat, season } of CATEGORIES) {
    const members = await categoryMembers(cat);
    for (const m of members) {
      if (m.ns !== 0 || !/^List of Olympic medalists in /.test(m.title)) continue;
      if (SKIP_PAGES.some((re) => re.test(m.title))) continue;
      out.push({ title: m.title, season });
    }
  }
  return out;
}

const TEMPLATE_RE = /\{\{\s*(Olympic medalists in [^{}|]+?)\s*\}\}/g;

/** Wikitext of a list page with its {{Olympic medalists in …}} transclusions inlined (one level). */
export async function listWikitext(title) {
  const wt = await wikitext(title);
  if (!wt) return null;
  const names = [...new Set([...wt.matchAll(TEMPLATE_RE)].map((m) => m[1]))];
  let out = wt;
  for (const name of names) {
    const body = (await wikitext('Template:' + name)) ?? '';
    out = out.split(`{{${name}}}`).join(body).split(`{{ ${name} }}`).join(body);
  }
  return out;
}

/** Wikipedia title → Wikidata QID for many titles (Map). */
export function resolveTitles(titles) {
  return titlesToQids(titles);
}

export { sleep };
