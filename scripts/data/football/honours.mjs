// Honours from Wikipedia squads and finals (fetched, never typed in):
//  - world-cup: players of each World Cup winning squad ("<year> FIFA World Cup squads", winner's section)
//  - euro: players of each European Championship winning squad ("UEFA Euro <year> squads" / "<year> European Nations' Cup squads")
//  - ucl: players in the line-up of each European Cup / Champions League final ("<year> European Cup final" or
//    "<year> UEFA Champions League final", "Team selection" section)
// Links are resolved to Wikidata items through the English Wikipedia article (schema:about), after following redirects.
// build.mjs keeps a UCL honour only when the player had a stint at the winning club in that season.
import { wikitext, wikiApi, sparql } from './lib.mjs';
import { WIKI_PAGES } from './collect.mjs';
import { finalsRowsFrom, fifaNames } from './lists-build.mjs';

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const plainHeading = (s) => s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'''?/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

// Text of the section whose heading is `name` (up to the next heading of the same or a higher level).
export function section(text, name) {
  const lines = text.split('\n');
  const target = name.toLowerCase();
  let start = -1, level = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(={2,6})(.*?)\1\s*$/);
    if (m && plainHeading(m[2]) === target) { start = i; level = m[1].length; break; }
  }
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(={2,6})[^=]/);
    if (m && m[1].length <= level) { end = i; break; }
  }
  return lines.slice(start + 1, end).join('\n');
}

// Article titles in a text, skipping lines about coaches, managers and referees.
// Handles [[Target]], [[Target|shown]], [[Target#section]] and {{sortname|First|Last}} (rendered as "First Last").
export function linkTitles(text) {
  const out = new Set();
  const add = (t) => {
    t = t.replace(/_/g, ' ').trim();
    if (!t || t.includes(':')) return;
    out.add(t[0].toUpperCase() + t.slice(1));
  };
  for (const line of text.split('\n')) {
    if (/\b(coach|manager|referee|assistant|official)\b/i.test(line)) continue;
    for (const m of line.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) add(m[1]);
    for (const m of line.matchAll(/\{\{\s*sortname\s*\|\s*([^|}]+?)\s*\|\s*([^|}]+?)\s*(?:\|[^}]*)?\}\}/gi)) add(`${m[1]} ${m[2]}`);
  }
  return [...out];
}

// Title → Wikidata item in one pass: redirects and normalisation followed by prop=pageprops (wikibase_item).
// Returns Map(original title → QID). Titles that don't resolve to an item are absent.
export async function resolveItems(titles) {
  const map = new Map();
  for (const batch of chunks([...new Set(titles)], 50)) {
    const j = await wikiApi('action=query&redirects=1&prop=pageprops&ppprop=wikibase_item&titles=' + encodeURIComponent(batch.join('|')));
    const q = j.query ?? {};
    const norm = Object.fromEntries((q.normalized ?? []).map((x) => [x.from, x.to]));
    const red = Object.fromEntries((q.redirects ?? []).map((x) => [x.from, x.to]));
    const qidOf = {};
    for (const p of Object.values(q.pages ?? {})) if (p.pageprops?.wikibase_item) qidOf[p.title] = p.pageprops.wikibase_item;
    for (const t of batch) {
      const n = red[norm[t] ?? t] ?? norm[t] ?? t;
      const qid = qidOf[n] ?? qidOf[red[t] ?? t];
      if (qid) map.set(t, qid);
    }
  }
  return map;
}

// First page of the candidate titles that exists; null if none.
async function firstPage(titles) {
  for (const t of titles) {
    try { return { title: t, text: await wikitext(t) }; } catch { /* missing page: try the next title */ }
  }
  return null;
}

// Redirect-aware canonical titles (Wikipedia API, 50 titles per request).
async function canonical(titles) {
  const map = new Map();
  for (const batch of chunks([...new Set(titles)], 50)) {
    const j = await wikiApi('action=query&redirects=1&titles=' + encodeURIComponent(batch.join('|')));
    const q = j.query ?? {};
    const norm = Object.fromEntries((q.normalized ?? []).map((x) => [x.from, x.to]));
    const red = Object.fromEntries((q.redirects ?? []).map((x) => [x.from, x.to]));
    for (const t of batch) { const n = norm[t] ?? t; map.set(t, red[n] ?? n); }
  }
  return map;
}

// Canonical article title → Wikidata item (English Wikipedia sitelink).
async function qids(titles) {
  const map = new Map();
  for (const batch of chunks([...new Set(titles)], 80)) {
    const rows = await sparql(`SELECT ?t ?p WHERE {
      VALUES ?t { ${batch.map((t) => `"${esc(t)}"@en`).join(' ')} }
      ?art schema:name ?t ; schema:about ?p ; schema:isPartOf <https://en.wikipedia.org/> .
    }`, 'article-qids');
    for (const r of rows) if (!map.has(r.t)) map.set(r.t, r.p);
  }
  return map;
}

// Returns { wc: [{year, team, titles}], euro: [...], ucl: [{year, titles}], report } with titles already canonical.
export async function collectHonours(fifaJson) {
  const codes = fifaNames(fifaJson);
  const report = { wcSquads: 0, wcMissing: [], euroSquads: 0, euroMissing: [], uclFinals: 0, uclMissing: [] };
  const wcRows = finalsRowsFrom(await wikitext(WIKI_PAGES.wc), { codes });
  const euroRows = finalsRowsFrom(await wikitext(WIKI_PAGES.euro), { codes });

  const wc = [];
  for (const r of wcRows) {
    const page = await firstPage([`${r.year} FIFA World Cup squads`]);
    const sec = page && section(page.text, r.winner);
    if (!sec) { report.wcMissing.push(`${r.year} ${r.winner}`); continue; }
    report.wcSquads++;
    wc.push({ year: r.year, team: r.winner, titles: linkTitles(sec) });
  }

  const euro = [];
  for (const r of euroRows) {
    const page = await firstPage([`UEFA Euro ${r.year} squads`, `${r.year} European Nations' Cup squads`]);
    const sec = page && section(page.text, r.winner);
    if (!sec) { report.euroMissing.push(`${r.year} ${r.winner}`); continue; }
    report.euroSquads++;
    euro.push({ year: r.year, team: r.winner, titles: linkTitles(sec) });
  }

  // UCL final pages: one link per final on the list page, e.g. "1956 European Cup final"
  const uclList = await wikitext(WIKI_PAGES.ucl);
  const finalTitles = new Map();
  for (const m of uclList.matchAll(/\[\[((?:19|20)\d{2} [^\]|#]*final)(?:\|[^\]]*)?\]\]/g)) {
    const y = Number(m[1].slice(0, 4));
    if (y > 2026) continue; // scheduled, not played (the list page's venue table links future finals)
    if (!finalTitles.has(y)) finalTitles.set(y, m[1]);
  }
  const ucl = [];
  for (const [year, title] of [...finalTitles].sort((a, b) => a[0] - b[0])) {
    let text;
    try { text = await wikitext(title); } catch { report.uclMissing.push(year); continue; }
    // The match report ("Match" with first/second half, details, summary) names the players who played.
    // "Team selection" is avoided: it also names the suspended and injured players.
    const lineup = section(text, 'Match') ?? section(text, 'Team selection');
    if (!lineup) { report.uclMissing.push(year); continue; }
    report.uclFinals++;
    ucl.push({ year, titles: linkTitles(lineup) });
  }

  // resolve every title: redirects → canonical → Wikidata item
  const allTitles = [...wc, ...euro, ...ucl].flatMap((x) => x.titles);
  const items = await resolveItems(allTitles);
  const pidsOf = (titles) => [...new Set(titles.map((t) => items.get(t)).filter(Boolean))];
  return {
    wc: wc.map((x) => ({ year: x.year, team: x.team, pids: pidsOf(x.titles) })),
    euro: euro.map((x) => ({ year: x.year, team: x.team, pids: pidsOf(x.titles) })),
    ucl: ucl.map((x) => ({ year: x.year, pids: pidsOf(x.titles) })),
    report,
  };
}
