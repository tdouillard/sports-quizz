// Stage 1 — network. Collects raw open data (Wikidata SPARQL + Wikipedia wikitext) into .cache/.
// Every query is cached, so a second run is offline and fast. `--refresh` re-downloads.
import { sparql, wikitext, chunked } from './lib.mjs';

// Top-flight league items per country (P118 "league of club" values). Each ID was checked against the
// English Wikipedia article of the same name (schema:about), e.g. en.wikipedia.org/wiki/Serie_A → Q15804.
export const LEAGUES = {
  eng: ['Q9448', 'Q754839'],  // Premier League; Football League First Division (1892–1992)
  esp: ['Q324867'],           // La Liga
  ita: ['Q15804'],            // Serie A (football)
  ger: ['Q82595'],            // Bundesliga
  fra: ['Q13394'],            // Ligue 1
};
export const TOP_LEAGUE_IDS = Object.values(LEAGUES).flat();
export const CANDIDATE_CAP = Number(process.env.FB_CAP ?? 6500);

const q = (ids) => ids.map((i) => `wd:${i}`).join(' ');

// Players who are association football players and whose career has a club of a top league.
export async function candidates() {
  const seen = new Map();
  for (const [cc, ids] of Object.entries(LEAGUES)) {
    const rows = await sparql(`SELECT ?p ?sl WHERE {
      VALUES ?lg { ${q(ids)} }
      ?club wdt:P118 ?lg .
      # p:/ps: (all statements), not wdt: (preferred only): Wikidata ranks the current club "preferred",
      # which would hide every past club of a player.
      ?p p:P54/ps:P54 ?club ; wdt:P106 wd:Q937857 ; wikibase:sitelinks ?sl .
    }`, `candidates-${cc}`);
    for (const r of rows) {
      const prev = seen.get(r.p);
      if (!prev || Number(prev.sl) < Number(r.sl)) seen.set(r.p, { id: r.p, sl: Number(r.sl) });
    }
    console.error(`  candidates ${cc}: ${rows.length} rows, ${seen.size} unique so far`);
  }
  return [...seen.values()].sort((a, b) => b.sl - a.sl);
}

export async function playerBase(ids) {
  return chunked(ids, 120, (c, i) => sparql(`SELECT ?p ?pl ?sl ?b ?h ?sc ?cit ?nick ?pseud ?short ?bn ?dod WHERE {
    VALUES ?p { ${q(c)} }
    ?p wikibase:sitelinks ?sl .
    OPTIONAL { ?p rdfs:label ?pl FILTER(LANG(?pl)='en') }
    OPTIONAL { ?p wdt:P569 ?b }
    OPTIONAL { ?p wdt:P570 ?dod }
    OPTIONAL { ?p wdt:P2048 ?h }
    OPTIONAL { ?p wdt:P1532 ?sc }
    OPTIONAL { ?p wdt:P27 ?cit }
    OPTIONAL { ?p wdt:P1449 ?nick FILTER(LANG(?nick)='en') }
    OPTIONAL { ?p wdt:P742 ?pseud }
    OPTIONAL { ?p wdt:P1813 ?short FILTER(LANG(?short)='en') }
    OPTIONAL { ?p wdt:P1477 ?bn FILTER(LANG(?bn)='en') }
  }`, `base-${i}`));
}

// English name from the English Wikipedia article title, for players whose rdfs:label (en) is missing.
export async function enNames(ids) {
  const map = {};
  const rows = await chunked(ids, 100, (c, i) => sparql(`SELECT ?p ?t WHERE {
    VALUES ?p { ${q(c)} }
    ?art schema:about ?p ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?t .
  }`, `ennames-${i}`));
  for (const r of rows) map[r.p] ??= r.t;
  return map;
}

export async function playerPositions(ids) {
  return chunked(ids, 200, (c, i) => sparql(`SELECT ?p ?pos WHERE { VALUES ?p { ${q(c)} } ?p wdt:P413 ?pos . }`, `pos-${i}`));
}

export async function playerAwards(ids) {
  return chunked(ids, 150, (c, i) => sparql(`SELECT ?p ?aw ?awl ?y585 ?y580 WHERE {
    VALUES ?p { ${q(c)} }
    ?p wdt:P166 ?aw .
    OPTIONAL { ?aw rdfs:label ?awl FILTER(LANG(?awl)='en') }
    OPTIONAL { ?p p:P166 ?st1 . ?st1 ps:P166 ?aw . ?st1 pq:P585 ?y585 . }
    OPTIONAL { ?p p:P166 ?st2 . ?st2 ps:P166 ?aw . ?st2 pq:P580 ?y580 . }
  }`, `awards-${i}`));
}

// Club memberships (P54). Qualifiers: start/end, loan transaction, shirt number, appearances, goals.
export async function playerCareers(ids) {
  return chunked(ids, 120, (c, i) => sparql(`SELECT ?p ?club ?from ?to ?acqL ?num ?apps ?goals WHERE {
    VALUES ?p { ${q(c)} }
    ?p p:P54 ?st . ?st ps:P54 ?club .
    OPTIONAL { ?st pq:P580 ?from }
    OPTIONAL { ?st pq:P582 ?to }
    OPTIONAL { ?st pq:P1642 ?acq . ?acq rdfs:label ?acqL FILTER(LANG(?acqL)='en') }
    OPTIONAL { ?st pq:P1618 ?num }
    OPTIONAL { ?st pq:P1350 ?apps }
    OPTIONAL { ?st pq:P1351 ?goals }
  }`, `career-${i}`));
}

export async function clubs(ids) {
  return chunked(ids, 120, (c, i) => sparql(`SELECT ?c ?cl ?sl ?cty ?sport ?lg ?coord ?venue ?city ?cityL ?cityc ?inc ?dis ?enTitle WHERE {
    VALUES ?c { ${q(c)} }
    ?c wikibase:sitelinks ?sl .
    OPTIONAL { ?c rdfs:label ?cl FILTER(LANG(?cl)='en') }
    OPTIONAL { ?c wdt:P17 ?cty }
    OPTIONAL { ?c wdt:P31 ?sport }
    OPTIONAL { ?c wdt:P118 ?lg }
    OPTIONAL { ?c wdt:P625 ?coord }
    OPTIONAL { ?c wdt:P115/wdt:P625 ?venue }
    OPTIONAL { ?c wdt:P131 ?city . ?city wdt:P625 ?cityc . OPTIONAL { ?city rdfs:label ?cityL FILTER(LANG(?cityL)='en') } }
    OPTIONAL { ?c wdt:P571 ?inc }
    OPTIONAL { ?c wdt:P576 ?dis }
    OPTIONAL { ?art schema:about ?c ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enTitle . }
  }`, `clubs-${i}`));
}

// English labels of arbitrary items (positions, leagues, countries, awards …).
export async function labels(ids) {
  const map = {};
  const rows = await chunked([...new Set(ids)], 200, (c, i) => sparql(`SELECT ?x ?l WHERE { VALUES ?x { ${q(c)} } ?x rdfs:label ?l FILTER(LANG(?l)='en') }`, `labels-${i}`));
  for (const r of rows) map[r.x] = r.l;
  return map;
}

// ISO 3166-1 alpha-2 of countries (P297). England/Scotland/Wales/N. Ireland have none → gb-*, by label.
export async function countryCodes(ids) {
  const rows = await chunked([...new Set(ids)], 200, (c, i) => sparql(`SELECT ?x ?iso WHERE { VALUES ?x { ${q(c)} } ?x wdt:P297 ?iso . }`, `iso-${i}`));
  const out = {};
  for (const r of rows) out[r.x] = r.iso.toLowerCase();
  return out;
}

// Fallback country for clubs whose P17 has no ISO code (defunct states etc.): the ISO code of the country
// containing the club's city (P131+), else of the successor state (P1366 "replaced by").
export async function clubCountries(ids) {
  const rows = await chunked(ids, 60, (c, i) => sparql(`SELECT ?c ?iso WHERE {
    VALUES ?c { ${q(c)} }
    { ?c wdt:P131 ?city . ?city wdt:P17 ?cc . ?cc wdt:P297 ?iso . }
    UNION { ?c wdt:P17/wdt:P1366 ?cc . ?cc wdt:P297 ?iso . }
  }`, `clubcty-${i}`));
  const out = {};
  for (const r of rows) out[r.c] ??= r.iso.toLowerCase(); // first answer wins (city before successor)
  return out;
}

// FIFA three-letter country codes (P3441) → English country name, for the World Cup / Euro lists.
export async function fifaCodes() {
  // P3441 sits on national-team items ("Uruguay national football team", "Uruguay Olympic football team" …):
  // every label per code is kept and build.mjs picks the senior men's team.
  const rows = await sparql(`SELECT ?code ?cl WHERE { ?c wdt:P3441 ?code ; rdfs:label ?cl . FILTER(LANG(?cl)='en') }`, 'fifa-codes-all');
  const out = {};
  for (const r of rows) (out[r.code] ??= []).push(r.cl);
  return out;
}

// Wikipedia: the list pages used for champions, cup finals and top scorers.
export const WIKI_PAGES = {
  eng: 'List of English football champions',
  esp: 'List of Spanish football champions',
  ita: 'List of Italian football champions',
  ger: 'List of German football champions',
  fra: 'List of French football champions',
  ucl: 'List of European Cup and UEFA Champions League finals',
  bdo: "Ballon d'Or",
  wc: 'List of FIFA World Cup finals',
  euro: 'List of UEFA European Championship finals',
  afcon: 'List of Africa Cup of Nations finals',
  copa: 'List of Copa América finals',
};
export async function wikiPages() {
  const out = {};
  for (const [k, title] of Object.entries(WIKI_PAGES)) out[k] = await wikitext(title);
  return out;
}
