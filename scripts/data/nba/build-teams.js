/* Builds data/nba/teams.json (+ .cache/teams-index.json and .cache/team-names.json used by later steps).
   Sources:
   - Wikipedia "List of defunct NBA teams" and "List of relocated NBA teams": franchise lineage, years, cities.
   - Wikipedia infobox of each CURRENT franchise article: current city and founding year.
   - Wikidata: coordinates (P625), country (P17 → P297), US state (P131 chain → P300).
   Current 30 franchises (conference, division, code, colours, mascot type): teams-meta.js. */
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wikitext, titlesToQids, getEntities, OUT, CACHE, log } from './lib.js';
import { tables, links, plain, yearsOf } from './wikitext.js';
import { CURRENT, RENAMES, DISPLAY_OVERRIDE, ARTICLE_OVERRIDE, CITY_TITLE } from './teams-meta.js';

const clean = (s) => s.replace(/[*^]+/g, '').replace(/\s+/g, ' ').trim();
const stripYear = (s) => s.replace(/\s*\(\d{4}\)$/, '');
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’.]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const nicknameOf = (name, city) => {
  if (city && name.startsWith(city + ' ')) return name.slice(city.length + 1);
  return name.split(' ').slice(-1)[0];
};

// ---------- 1. Lineage from the two Wikipedia tables ----------
const defunctPage = tables(await wikitext('List of defunct NBA teams'));
const relocPage = tables(await wikitext('List of relocated NBA teams'));
const defunctTable = defunctPage.find((t) => t.rows.some((r) => r.cells.some((c) => /Years active/.test(c.text))));
const permTable = relocPage.find((t) => t.rows.some((r) => r.cells.some((c) => /Moved to/.test(c.text))));
if (!defunctTable || !permTable) throw new Error('could not find the expected Wikipedia tables');
// data rows: at least 2 cells, first cell is a team name (not a header or a stray "|" markup line)
const dataRows = (t) => t.rows.filter((r) => r.cells.length >= 2 && !/^\||^(Team|First|Last|Win%|PA)$/.test(r.cells[0].text.trim()));

const nodes = new Map(); // display name -> { name, title, from, to, cityTitle, origin }
const edges = [];        // [fromName, toName]
const getNode = (name) => {
  if (!nodes.has(name)) nodes.set(name, { name, title: null, from: null, to: null, cityTitle: null, origin: [] });
  return nodes.get(name);
};

for (const r of dataRows(defunctTable)) {
  const c = r.cells;
  const raw = clean(c[0].text);
  if (!raw) continue;
  // columns: Team | City | Years active | ...  (some rows have no City cell: Team | Years | Seasons)
  const noCity = /^\d{4}|^Never played/.test(c[1].text);
  const years = yearsOf((noCity ? c[1] : c[2]).text);
  if (!years[0]) continue; // "Never played" (BAA Buffalo, Indianapolis)
  const name = DISPLAY_OVERRIDE[`defunct:${raw}`] ?? raw;
  const n = getNode(name);
  n.from = years[0]; n.to = years[1];
  n.title = c[0].links[0] ?? raw;
  if (!noCity && c[1].links.length) n.cityTitle = c[1].links[0];
  n.origin.push('defunct');
}

for (const r of dataRows(permTable)) {
  const c = r.cells;
  if (!/^\d{4}$/.test(c[1].text) || !/^\d{4}$/.test(c[2].text) || !c[3].text) continue;
  const fromRaw = clean(c[0].text);
  const toRaw = clean(c[3].text);
  const fromName = DISPLAY_OVERRIDE[`relocated:${fromRaw}`] ?? fromRaw;
  const toName = DISPLAY_OVERRIDE[`relocated:${toRaw}`] ?? toRaw;
  const n = getNode(fromName);
  n.from = +c[1].text; n.to = +c[2].text;
  n.title = c[0].links[0] ?? fromRaw;
  n.origin.push('relocated');
  getNode(toName);
  edges.push([fromName, toName]);
}

for (const cur of CURRENT) {
  const n = getNode(cur.name);
  n.title = cur.title;
  n.current = cur;
}
for (const [name, title] of Object.entries(ARTICLE_OVERRIDE)) if (nodes.has(name)) nodes.get(name).title = title;
for (const [a, b] of RENAMES) { getNode(a); getNode(b); edges.push([a, b]); }
for (const [a, b] of edges) {
  if (!nodes.has(a) || !nodes.has(b)) throw new Error(`edge refers to unknown team: ${a} -> ${b}`);
}

// ---------- 2. Franchises = connected components of the lineage edges ----------
const parent = new Map([...nodes.keys()].map((k) => [k, k]));
const find = (x) => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x))), parent.get(x)));
for (const [a, b] of edges) parent.set(find(a), find(b));
const comps = new Map();
for (const name of nodes.keys()) {
  const root = find(name);
  if (!comps.has(root)) comps.set(root, []);
  comps.get(root).push(name);
}

// root = the current franchise if the component has one, else the latest defunct node
const franchises = [...comps.values()].map((members) => {
  const ns = members.map((m) => nodes.get(m));
  const root = ns.find((n) => n.current) ?? [...ns].sort((a, b) => (b.to ?? 0) - (a.to ?? 0))[0];
  const cur = root.current ?? null;
  const city = cur ? cur.city : null;
  const nickname = cur ? nicknameOf(cur.name, cur.city) : nicknameOf(stripYear(root.name), null);
  return { ns, root, cur, nickname };
});

// city of each lineage node (for coordinates): the root uses its infobox city; history nodes use
// the defunct table's City link or the city part of the team name (Wikipedia franchise articles show the
// CURRENT city in their infobox, so they cannot be used for old nodes).
for (const f of franchises) {
  for (const n of f.ns) {
    if (n === f.root && f.cur) continue;
    if (n.cityTitle) continue;
    const base = stripYear(n.name);
    // "Fort Wayne Pistons" → "Fort Wayne" (nickname removed); otherwise drop the last word ("Rochester Royals" → "Rochester")
    const text = (base.endsWith(' ' + f.nickname) ? base.slice(0, -(f.nickname.length + 1)) : base.replace(/\s+\S+$/, '')).trim();
    n.cityText = text || null;
    n.cityTitle = text ? (CITY_TITLE[text] !== undefined ? CITY_TITLE[text] : text) : null;
  }
}

// ---------- 3. Infobox (current franchise articles) and Wikidata locations ----------
const rootInfo = {};
for (const f of franchises) {
  const t = f.root.title;
  if (rootInfo[t]) continue;
  let wt = '';
  try { wt = await wikitext(t); } catch (e) { log(`  no article for ${t}: ${e.message}`); }
  const m = wt.match(/^\|\s*(?:location|city)\s*=\s*([^\n]*(?:\n(?!\s*\|)[^\n]*)*)/im);
  const fy = wt.match(/^\|\s*(?:founded|established)\s*=\s*[^\n]*?(1[89]\d\d|20\d\d)/im);
  rootInfo[t] = {
    cityTitle: m ? links(m[1])[0] ?? null : null,
    founded: fy ? +fy[1] : null,
  };
}
for (const f of franchises) {
  if (f.cur) f.root.cityTitle = rootInfo[f.root.title].cityTitle ?? CITY_TITLE[f.cur.city] ?? f.cur.city;
  else if (!f.root.cityTitle) f.root.cityTitle = null;
}

const allCityTitles = [...new Set(franchises.flatMap((f) => f.ns.map((n) => n.cityTitle)).filter(Boolean))];
const cityQ = await titlesToQids(allCityTitles);
const ent = await getEntities([...new Set(Object.values(cityQ).filter(Boolean))], 'claims|labels');
const need = new Set();
for (const e of Object.values(ent)) {
  for (const s of e.claims?.P17 ?? []) need.add(s.mainsnak?.datavalue?.value?.id);
  for (const s of e.claims?.P131 ?? []) need.add(s.mainsnak?.datavalue?.value?.id);
}
let E = { ...ent };
// two more levels of P131 parents (states), fetched once
for (let depth = 0; depth < 3 && need.size; depth++) {
  const ids = [...need].filter((x) => x && !E[x]);
  if (!ids.length) break;
  Object.assign(E, await getEntities(ids, 'claims|labels'));
  const next = new Set();
  for (const id of ids) for (const s of E[id]?.claims?.P131 ?? []) next.add(s.mainsnak?.datavalue?.value?.id);
  need.clear(); for (const x of next) need.add(x);
}
const claimVal = (e, p) => (e?.claims?.[p] ?? []).map((s) => s.mainsnak?.datavalue?.value).filter(Boolean);
const countryOf = (q, d = 0) => {
  const e = E[q];
  if (!e || d > 4) return null;
  const c17 = claimVal(e, 'P17')[0];
  if (c17) {
    const iso = claimVal(E[c17.id], 'P297')[0];
    return iso ? String(iso).toLowerCase() : null;
  }
  for (const p of claimVal(e, 'P131')) { const r = countryOf(p.id, d + 1); if (r) return r; }
  return null;
};
const stateOf = (q, d = 0) => {
  const e = E[q];
  if (!e || d > 4) return null;
  if (claimVal(e, 'P31').some((x) => x.id === 'Q35657')) {
    const code = claimVal(e, 'P300')[0];
    return code ? { code: String(code).replace(/^US-/, '').toLowerCase(), name: e.labels?.en?.value ?? null } : null;
  }
  for (const p of claimVal(e, 'P131')) { const r = stateOf(p.id, d + 1); if (r) return r; }
  return null;
};
function locate(cityTitle) {
  const q = cityTitle ? cityQ[cityTitle] : null;
  if (!q) return null;
  const c = claimVal(E[q], 'P625')[0];
  if (!c) return null;
  return { lat: +c.latitude.toFixed(3), lng: +c.longitude.toFixed(3), country: countryOf(q), state: stateOf(q) };
}

// ---------- 4. Colours ----------
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const textColour = (bg, fg) => [fg, '#FFFFFF', '#000000'].sort((a, b) => contrast(bg, b) - contrast(bg, a))[0];

// ---------- 5. Team objects ----------
const teams = [];
const franchiseOf = new Map(); // lineage node -> team id (used by the player step)
const usedIds = new Set();
for (const f of franchises) {
  const { ns, root, cur, nickname } = f;
  const short = cur ? cur.short : nickname.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
  const id = `nba-${cur ? short.toLowerCase() : slug(nickname)}`;
  if (usedIds.has(id)) throw new Error(`duplicate team id ${id}`);
  usedIds.add(id);
  const loc = locate(root.cityTitle);
  const cityName = cur ? cur.city : (root.cityText || (root.cityTitle ?? '').replace(/,.*$/, '') || stripYear(root.name));

  const history = ns
    .filter((n) => n !== root && n.from && n.to !== null && n.origin.length)
    .sort((a, b) => a.from - b.from)
    .map((n) => {
      const l = locate(n.cityTitle);
      if (!l) log(`  no coordinates for former name ${n.name} (${n.cityTitle}); not in history`);
      const city = n.cityText ?? (n.cityTitle ?? stripYear(n.name)).replace(/,.*$/, '');
      return l ? { name: stripYear(n.name), city, lat: l.lat, lng: l.lng, from: n.from, to: n.to } : null;
    })
    .filter(Boolean);

  if (!loc) {
    log(`  skipped franchise without coordinates: ${stripYear(root.name)} (${root.cityTitle})`);
    continue;
  }
  const founded = cur ? (rootInfo[root.title].founded ?? Math.min(...ns.filter((n) => n.from).map((n) => n.from))) : Math.min(...ns.filter((n) => n.from).map((n) => n.from));
  const group = cur ? cur.group : (loc.lng > -100 ? 'east' : 'west');
  const colours = cur ? [cur.bg, textColour(cur.bg, cur.fg)] : ['#4B5563', '#FFFFFF'];
  const tags = [];
  if (cur?.mascot) tags.push(cur.mascot);
  if (loc.state) { tags.push(`state-${loc.state.code}`); if (loc.state.name) tags.push(slug(loc.state.name)); }
  const name = cur ? cur.name : stripYear(root.name);
  const aliases = [...new Set([nickname, ...history.map((h) => h.name), ...ns.map((n) => stripYear(n.name))].filter((a) => a && a !== name))];

  teams.push({
    id, name, short, aliases,
    country: loc.country ?? 'us',
    city: cityName,
    lat: loc.lat, lng: loc.lng,
    colours,
    founded,
    league: 'nba',
    group,
    ...(cur ? { division: cur.division } : {}),
    active: !!cur,
    ...(history.length ? { history } : {}),
    ...(tags.length ? { tags: [...new Set(tags)] } : {}),
  });
  for (const n of ns) franchiseOf.set(n, id);
}

teams.sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name));
writeFileSync(join(OUT, 'teams.json'), JSON.stringify(teams));

// indexes for the later steps
const nodeTitleList = [...new Set([...franchiseOf.keys()].map((n) => n.title))];
const titleQ = await titlesToQids(nodeTitleList);
const byQid = {};
for (const [n, id] of franchiseOf) { const q = titleQ[n.title]; if (q) byQid[q] = id; }
writeFileSync(join(CACHE, 'teams-index.json'), JSON.stringify({ byQid }, null, 1));
const names = [...franchiseOf].map(([n, id]) => ({ id, name: stripYear(n.name), from: n.from ?? null, to: n.to ?? null, origin: n.origin }));
writeFileSync(join(CACHE, 'team-names.json'), JSON.stringify(names, null, 1));
writeFileSync(join(CACHE, 'team-nicknames.json'), JSON.stringify(Object.fromEntries(teams.map((t) => [t.id, t.aliases[0]]))));
log(`teams: ${teams.length} (${teams.filter((t) => t.active).length} active)`);
