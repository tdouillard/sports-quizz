/* Builds data/nba/players.json from Wikidata (membership, attributes) and Wikipedia award tables (honours).
   Requires data/nba/teams.json and .cache/teams-index.json (run build-teams.js first). */
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sparql, getEntities, wikitext, titlesToQids, OUT, CACHE, log } from './lib.js';
import { tables, sections, yearsOf } from './wikitext.js';
import { champions } from './champions.js';
import { fetchRosters } from './rosters.js';
import { fetchAllStars, fetchDrafts, fetchHof } from './extras.js';

const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const teamsJson = JSON.parse(readFileSync(join(OUT, 'teams.json'), 'utf8'));
const teamById = Object.fromEntries(teamsJson.map((t) => [t.id, t]));
const { byQid: teamByQid } = JSON.parse(readFileSync(join(CACHE, 'teams-index.json'), 'utf8'));
const NAISMITH = 'Q290922';

// ---------- 1. Membership: every basketball player with a stint in one of our franchises ----------
const members = new Map(); // player QID -> { sitelinks, stints: [{ team, start, end }] }
const teamQids = Object.keys(teamByQid);
let nRows = 0;
for (const b of chunk(teamQids, 12)) {
  const rows = await sparql(`SELECT ?p ?team ?start ?end ?sl WHERE {
    VALUES ?team { ${b.map((q) => 'wd:' + q).join(' ')} }
    ?p wdt:P106 wd:Q3665646 ; p:P54 ?st .
    ?st ps:P54 ?team .
    OPTIONAL { ?st pq:P580 ?start }
    OPTIONAL { ?st pq:P582 ?end }
    ?p wikibase:sitelinks ?sl .
  }`, 'members');
  nRows += rows.length;
  for (const r of rows) {
    const p = r.p.split('/').pop();
    if (!members.has(p)) members.set(p, { sitelinks: +r.sl, stints: [] });
    members.get(p).stints.push({ team: r.team.split('/').pop(), start: r.start ?? null, end: r.end ?? null });
  }
}
log(`membership rows ${nRows}, players ${members.size}`);

// ---------- 2. Honours from Wikipedia award tables (names resolved to QIDs through Wikipedia pageprops) ----------
const AWARD_PAGES = [
  { page: 'NBA Most Valuable Player Award', kind: 'mvp', seasonFrom: 'start' },
  { page: 'NBA Finals Most Valuable Player Award', kind: 'finals-mvp', seasonFrom: 'end' },
  { page: 'NBA Rookie of the Year Award', kind: 'roy', seasonFrom: 'start' },
  { page: 'NBA Defensive Player of the Year Award', kind: 'dpoy', seasonFrom: 'start' },
  { page: 'List of NBA annual scoring leaders', kind: 'scoring-champ', seasonFrom: 'start' },
];
const awardRows = [];
for (const a of AWARD_PAGES) {
  const wt = await wikitext(a.page);
  const tbs = tables(wt);
  const main = tbs.sort((x, y) => y.rows.length - x.rows.length)[0];
  const hdr = main.rows.find((r) => r.cells.length >= 2 && /Player|Winner/i.test(r.cells.map((c) => c.text).join(' ')));
  const playerCol = hdr ? hdr.cells.findIndex((c) => /Player|Winner/i.test(c.text)) : 1;
  let n = 0, seen = 0;
  for (const r of main.rows) {
    if (r.cells.length < 2) continue;
    const seasonText = r.cells[0].text;
    const ys = yearsOf(seasonText);
    if (!ys[0]) continue;
    // season-start tables (MVP, ROY, DPOY, scoring) list "1955" / "1955–56" for the season starting in 1955:
    // the season end year is start + 1. Finals MVP tables list the year the Finals were played (= season end).
    const year = a.seasonFrom === 'start' ? ys[0] + 1 : ys[0];
    const cell = r.cells[playerCol];
    const name = cell?.text.replace(/[*^†§]|\(\d\)/g, '').trim();
    const title = cell?.links[0] ?? null;
    seen++;
    if (!name) continue;
    awardRows.push({ kind: a.kind, year, name, title });
    n++;
  }
  log(`  ${a.page}: ${n}/${seen} rows`);
}
// Scoring leaders: the scoring table lists the season in the first column as "1946–47" style or {{nbay}}; handled above.
const titleQ = await titlesToQids([...new Set(awardRows.map((r) => r.title).filter(Boolean))]);
const honourAwards = []; // { qid, kind, year }
for (const r of awardRows) {
  const q = r.title ? titleQ[r.title] : null;
  if (!q) { r.unresolved = true; continue; }
  honourAwards.push({ qid: q, kind: r.kind, year: r.year });
}
log(`honour rows ${awardRows.length}, resolved ${honourAwards.length}, unresolved ${awardRows.filter((r) => r.unresolved).length}`);
for (const h of honourAwards) if (!members.has(h.qid)) members.set(h.qid, { sitelinks: 0, stints: [] });

// ---------- 3. Entity details for every candidate ----------
const allQ = [...members.keys()];
log(`fetching ${allQ.length} player entities`);
const ents = await getEntities(allQ, 'labels|claims|aliases');
// Some items have no English label (e.g. Stephen Curry's basketball item): use the English Wikipedia title as name
const noLabel = allQ.filter((q) => !ents[q]?.labels?.en?.value);
if (noLabel.length) {
  const sl = await getEntities(noLabel, 'sitelinks');
  let fixed = 0;
  for (const q of noLabel) {
    const title = sl[q]?.sitelinks?.enwiki?.title;
    if (title && ents[q]) { ents[q] = { ...ents[q], labels: { en: { value: title } } }; fixed++; }
  }
  log(`players without an English label: ${noLabel.length}, named from the English Wikipedia title: ${fixed}`);
}
const claims = (e, p) => (e?.claims?.[p] ?? []).filter((s) => s.rank !== 'deprecated');
const val = (s) => s?.mainsnak?.datavalue?.value;
const qualVals = (s, p) => (s.qualifiers?.[p] ?? []).map((q) => q.datavalue?.value);

// referenced items: positions, countries, colleges
const refIds = new Set();
for (const q of allQ) {
  const e = ents[q];
  for (const s of claims(e, 'P413')) refIds.add(val(s)?.id);
  for (const s of claims(e, 'P27')) refIds.add(val(s)?.id);
  for (const s of claims(e, 'P69')) refIds.add(val(s)?.id);
}
refIds.delete(undefined);
log(`fetching ${refIds.size} referenced items`);
const refs = await getEntities([...refIds], 'labels|claims');
const label = (q) => refs[q]?.labels?.en?.value ?? ents[q]?.labels?.en?.value ?? null;

const POSITION = (lbl) => {
  if (!lbl) return null;
  const l = lbl.toLowerCase();
  if (/guard/.test(l)) return 'G';
  if (/forward/.test(l)) return 'F';
  if (/center|centre|pivot/.test(l)) return 'C';
  return null;
};
const isoOf = (cQ) => {
  const iso = (refs[cQ]?.claims?.P297 ?? [])[0]?.mainsnak?.datavalue?.value;
  return iso ? String(iso).toLowerCase() : null;
};
const seasonEnd = (time, precision) => {
  const m = /^[+-]?(\d{4})-(\d{2})/.exec(time);
  if (!m) return null;
  const y = +m[1], mo = +m[2];
  if (precision <= 9) return y;               // year-only dates: taken as given
  return mo >= 8 ? y + 1 : y;                 // Aug–Dec belongs to the next season
};
const isoDate = (time, precision) => {
  const m = /^[+-]?(\d{4})-(\d{2})-(\d{2})/.exec(time);
  if (!m) return null;
  if (precision >= 11) return `${m[1]}-${m[2]}-${m[3]}`;
  if (precision === 10) return `${m[1]}-${m[2]}`;
  return m[1];
};

// ---------- 4a. Champion honours from the Wikipedia season roster pages ----------
// Each champion season page ("1996–97 Chicago Bulls season") has a "Roster" section listing {{player2}} entries
// (first/last name). A roster name is matched to a candidate player by label; when several share the name, the
// one with a stint for the champion franchise in that season is taken. Skipped: names with no candidate.
const honoursByQ = {};
for (const h of honourAwards) (honoursByQ[h.qid] ??= []).push({ kind: h.kind, year: h.year });
// English label → candidate QIDs (roster names are matched through this map)
const byLabel = new Map();
for (const q of allQ) {
  const nm = ents[q]?.labels?.en?.value;
  if (nm) (byLabel.get(nm) ?? byLabel.set(nm, []).get(nm)).push(q);
}
{
  const champs = await champions();
  const stat = { seasons: champs.length, noPage: 0, noRoster: 0, entries: 0, matched: 0, ambiguousUnresolved: 0, unknownName: 0 };
  const seen = new Set();
  for (const c of champs) {
    const title = `${c.year - 1}–${String(c.year).slice(2)} ${c.winner} season`;
    let wt = null;
    try { wt = await wikitext(title); } catch { stat.noPage++; continue; }
    const roster = sections(wt).find((s) => /^Roster$/i.test(s.title));
    if (!roster) { stat.noRoster++; continue; }
    for (const m of roster.text.matchAll(/\{\{\s*player2\s*\|([^}]*)\}\}/gi)) {
      stat.entries++;
      const params = Object.fromEntries(m[1].split('|').map((p) => p.split('=').map((x) => x.trim())).filter((a) => a.length === 2));
      const name = `${params.first ?? ''} ${params.last ?? ''}`.trim();
      const cands = byLabel.get(name) ?? [];
      if (!cands.length) { stat.unknownName++; continue; }
      const covering = cands.filter((q) => members.get(q).stints.some((s) => {
        if (teamByQid[s.team] !== c.winnerTeamId) return false;
        const sy = s.start ? seasonEnd(s.start, 11) : null;
        const ey = s.end ? seasonEnd(s.end, 11) : null;
        return (sy === null || sy <= c.year) && (ey === null || ey >= c.year);
      }));
      // duplicate Wikidata items for one person are common: the one with more sitelinks is the person
      const best = (qs) => [...qs].sort((a, b) => members.get(b).sitelinks - members.get(a).sitelinks)[0];
      const pick = covering.length ? best(covering) : cands.length === 1 ? cands[0] : null;
      if (!pick) { stat.ambiguousUnresolved++; continue; }
      const key = `${pick}|${c.year}`;
      if (seen.has(key)) continue;
      seen.add(key);
      stat.matched++;
      (honoursByQ[pick] ??= []).push({ kind: 'champion', year: c.year, teamId: c.winnerTeamId });
    }
  }
  log(`champion rosters: ${JSON.stringify(stat)}`);
}

// ---------- 4b. Stints from the Wikipedia season rosters (main source; Wikidata dates are sparse) ----------
const rosterStore = await fetchRosters({ quiet: true });
const rosterSeasons = new Map(); // QID -> Map(teamId -> Set(season end years))
const rosterStat = { pages: 0, entries: 0, matched: 0, unmatched: 0, ambiguous: 0 };
for (const [key, names] of Object.entries(rosterStore)) {
  if (!names) continue;
  rosterStat.pages++;
  const [teamId, yr] = key.split('|');
  const year = +yr;
  for (const nm of names) {
    rosterStat.entries++;
    const cands = byLabel.get(nm) ?? [];
    let pick = cands.length === 1 ? cands[0] : null;
    if (cands.length > 1) {
      const withTeam = cands.filter((q) => members.get(q).stints.some((s) => teamByQid[s.team] === teamId));
      pick = withTeam.length ? [...withTeam].sort((a, b) => members.get(b).sitelinks - members.get(a).sitelinks)[0] : null;
      if (!pick) rosterStat.ambiguous++;
    }
    if (!pick) { rosterStat.unmatched++; continue; }
    rosterStat.matched++;
    if (!rosterSeasons.has(pick)) rosterSeasons.set(pick, new Map());
    const byTeam = rosterSeasons.get(pick);
    if (!byTeam.has(teamId)) byTeam.set(teamId, new Set());
    byTeam.get(teamId).add(year);
  }
}
log(`rosters: ${JSON.stringify(rosterStat)}`);
const runsOf = (years) => {
  const runs = [];
  for (const y of [...years].sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && y === last[1] + 1) last[1] = y; else runs.push([y, y]);
  }
  return runs;
};

// ---------- 4a2. All-Star selections, Hall of Fame and draft picks from Wikipedia (extras.js) ----------
let wikidataSkipped = 0;
const inSet = new Set(allQ);
const extraStat = { allStarRows: 0, allStarAdded: 0, hofAdded: 0, draftAdded: 0, draftByName: 0 };
const draftByQ = {};
{
  const allStarRows = await fetchAllStars();
  const seenAS = new Set();
  for (const r of allStarRows) {
    if (!r.qid || !inSet.has(r.qid)) continue;
    extraStat.allStarRows++;
    const k = `${r.qid}|${r.year}`;
    if (seenAS.has(k)) continue;
    seenAS.add(k);
    (honoursByQ[r.qid] ??= []).push({ kind: 'all-star', year: r.year });
    extraStat.allStarAdded++;
  }
  for (const r of await fetchHof()) {
    if (!r.qid || !inSet.has(r.qid)) continue;
    (honoursByQ[r.qid] ??= []).push({ kind: 'hof', year: r.year });
    extraStat.hofAdded++;
  }
  // draft: link title first; without a link, a name that is unique among our players
  for (const r of await fetchDrafts()) {
    let q = r.qid && inSet.has(r.qid) ? r.qid : null;
    if (!q && !r.title) {
      const c = byLabel.get(r.name) ?? [];
      if (c.length === 1) { q = c[0]; extraStat.draftByName++; }
    }
    if (!q || draftByQ[q]) continue;
    draftByQ[q] = { year: r.year, pick: r.pick };
    extraStat.draftAdded++;
  }
}
log(`extras: ${JSON.stringify(extraStat)}`);

// ---------- 4. Build player objects ----------

const players = [];
const usedIds = new Set();
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’.]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const dropped = { noName: 0, noStints: 0, noPositions: 0, noNationality: 0 };
for (const q of allQ) {
  const e = ents[q];
  const name = e?.labels?.en?.value;
  if (!name) { dropped.noName++; continue; }
  const m = members.get(q);

  // stints: roster seasons (runs of consecutive seasons per franchise); Wikidata dated memberships only for
  // franchises with no roster evidence. A run ending in the last season (2026 = 2025–26) with an active franchise is current.
  const stints = [];
  const rs = rosterSeasons.get(q);
  if (rs) for (const [teamId, years] of rs) for (const [a, b] of runsOf(years)) {
    stints.push({ teamId, from: a, to: b === 2026 && teamById[teamId].active ? null : b });
  }
  for (const s of m.stints) {
    const teamId = teamByQid[s.team];
    if (!teamId) continue;
    const sy = s.start ? seasonEnd(s.start, 11) : null;
    const ey = s.end ? seasonEnd(s.end, 11) : null;
    let from = sy, to = ey;
    if (from === null && to !== null) from = to;
    if (from === null) continue;
    if (to === null && !teamById[teamId].active) to = from;
    if (to === null && from < 2024) to = from;
    if (to !== null && to < from) to = from;
    // Wikidata's "Charlotte Hornets" is the current article, so its 1988–2002 membership is the New Orleans franchise
    const tid = teamId === 'nba-cha' && from <= 2003 ? 'nba-nop' : teamId;
    // Wikidata is used only where the franchise has no roster page for those seasons (per franchise-season, not per player)
    let hasRoster = false;
    for (let y = from; y <= (to ?? 2026); y++) if (rosterStore[`${tid}|${y}`]) { hasRoster = true; break; }
    if (hasRoster) { wikidataSkipped++; continue; }
    stints.push({ teamId: tid, from, to });
  }
  if (!stints.length) { dropped.noStints++; continue; }

  // positions
  const positions = [...new Set(claims(e, 'P413').map((s) => POSITION(label(val(s)?.id))).filter(Boolean))];
  if (!positions.length) { dropped.noPositions++; continue; }
  // nationality
  const nationality = [...new Set(claims(e, 'P27').map((s) => isoOf(val(s)?.id)).filter(Boolean))];
  if (!nationality.length) { dropped.noNationality++; continue; }
  // born
  const b = claims(e, 'P569')[0];
  const born = b ? isoDate(val(b).time, val(b).precision) : null;
  // height in cm
  let heightCm;
  for (const s of claims(e, 'P2048')) {
    const v = val(s);
    if (!v) continue;
    const amount = parseFloat(v.amount);
    const unit = v.unit ?? '';
    const cm = unit.endsWith('Q11573') ? amount * 100 : unit.endsWith('Q174728') ? amount : null;
    if (cm && cm >= 150 && cm <= 245) { heightCm = Math.round(cm); break; }
  }
  // shirt number: prefer the statement tied to the franchise with most stints
  let number;
  {
    const cands = claims(e, 'P1618').map((s) => {
      const team = qualVals(s, 'P642')[0]?.id;
      const tid = team ? teamByQid[team] : null;
      return { n: val(s)?.trim?.() ?? String(val(s)), tid };
    }).filter((c) => c.n);
    if (cands.length) {
      const score = (c) => (c.tid ? stints.filter((x) => x.teamId === c.tid).length : 0);
      cands.sort((x, y) => score(y) - score(x));
      const n = parseInt(cands[0].n, 10);
      if (!Number.isNaN(n)) number = n;
    }
  }
  // college (first educational institution that is not a high school)
  let college = null;
  for (const s of claims(e, 'P69')) {
    const l = label(val(s)?.id);
    if (l && /universit|college|institute|academy|state/i.test(l) && !/high school/i.test(l)) { college = l; break; }
  }
  // draft: from the Wikipedia draft pages only (draftByQ), see step 4c
  const draft = draftByQ[q] ?? null;
  const honours = [...(honoursByQ[q] ?? [])];
  for (const s of [...claims(e, 'P166'), ...claims(e, 'P463')]) {
    if (val(s)?.id !== NAISMITH) continue;
    const when = qualVals(s, 'P580')[0] ?? qualVals(s, 'P585')[0];
    const yr = when ? +when.time.slice(1, 5) : null;
    if (yr) honours.push({ kind: 'hof', year: yr });
  }
  const hk = new Set();
  const honourOut = honours.filter((h) => { const k = `${h.kind}|${h.year}|${h.teamId ?? ''}`; if (hk.has(k)) return false; hk.add(k); return true; })
    .sort((a, b) => a.year - b.year || a.kind.localeCompare(b.kind));

  // aliases: nickname (P1449, en), pseudonym (P742) and English aliases
  const nick = claims(e, 'P1449').map((s) => val(s)).filter((v) => v?.language === 'en').map((v) => v.text);
  const pseud = claims(e, 'P742').map((s) => val(s)).filter((v) => typeof v === 'string');
  const enAliases = (e?.aliases?.en ?? []).map((a) => a.value);
  const aliases = [...new Set([...nick, ...pseud, ...enAliases])].filter((a) => a && a !== name).slice(0, 6);

  let base = `nba-${slug(name)}`;
  let id = base, k = 2;
  while (usedIds.has(id)) id = `${base}-${k++}`;
  usedIds.add(id);

  const p = {
    id, name, aliases, fame: 0,
    nationality, born,
    positions,
    ...(heightCm ? { heightCm } : {}),
    ...(number !== undefined ? { number } : {}),
    stints: stints.sort((a, b) => a.from - b.from),
    honours: honourOut.map((h) => ({ kind: h.kind, year: h.year, ...(h.teamId ? { teamId: h.teamId } : {}) })),
    extra: { college, draft },
    _sitelinks: m.sitelinks,
  };
  players.push(p);
}

// ---------- 4c. One person under several Wikidata items → merge; different people with one name → disambig ----------
// The same person is recognised by the same birth date, or by a shared franchise season (two different players
// with one name on one roster in one season is not plausible).
const seasonSet = (stints) => {
  const out = new Map(); // teamId -> Set(season end years)
  for (const s of stints) {
    const set = out.get(s.teamId) ?? new Set();
    for (let y = s.from; y <= (s.to ?? 2026); y++) set.add(y);
    out.set(s.teamId, set);
  }
  return out;
};
const stintsOf = (byTeam) => {
  const out = [];
  for (const [teamId, years] of byTeam) for (const [a, b] of runsOf(years)) {
    out.push({ teamId, from: a, to: b === 2026 && teamById[teamId].active ? null : b });
  }
  return out.sort((x, y) => x.from - y.from);
};
const sharesSeason = (a, b) => {
  const sa = seasonSet(a.stints), sb = seasonSet(b.stints);
  for (const [t, ys] of sa) { const yb = sb.get(t); if (yb && [...ys].some((y) => yb.has(y))) return true; }
  return false;
};
const mergeInto = (keep, other) => {
  keep.stints = stintsOf(seasonSet([...keep.stints, ...other.stints]));
  const hk = new Set(keep.honours.map((h) => `${h.kind}|${h.year}|${h.teamId ?? ''}`));
  for (const h of other.honours) {
    const k = `${h.kind}|${h.year}|${h.teamId ?? ''}`;
    if (!hk.has(k)) { hk.add(k); keep.honours.push(h); }
  }
  keep.honours.sort((a, b) => a.year - b.year || a.kind.localeCompare(b.kind));
  keep.aliases = [...new Set([...keep.aliases, ...other.aliases, other.name])].filter((a) => a && a !== keep.name).slice(0, 6);
  keep.nationality = [...new Set([...keep.nationality, ...other.nationality])];
  keep.positions = [...new Set([...keep.positions, ...other.positions])];
  keep.born = keep.born ?? other.born;
  keep.heightCm = keep.heightCm ?? other.heightCm;
  keep.number = keep.number ?? other.number;
  keep.extra.college = keep.extra.college ?? other.extra.college;
  keep.extra.draft = keep.extra.draft ?? other.extra.draft;
  keep._sitelinks = Math.max(keep._sitelinks, other._sitelinks);
};
const byName = new Map();
for (const p of players) (byName.get(p.name) ?? byName.set(p.name, []).get(p.name)).push(p);
const removed = new Set();
const dupStat = { groups: 0, merged: 0, disambiguated: 0 };
for (const group of byName.values()) {
  if (group.length < 2) continue;
  dupStat.groups++;
  const keepers = [];
  for (const p of [...group].sort((a, b) => b._sitelinks - a._sitelinks)) {
    const twin = keepers.find((k) => (k.born && p.born && k.born === p.born) || sharesSeason(k, p));
    if (twin) { mergeInto(twin, p); removed.add(p); dupStat.merged++; } else keepers.push(p);
  }
  if (keepers.length > 1) for (const p of keepers) {
    p.disambig = p.born ? `(born ${p.born.slice(0, 4)})` : `(debut ${Math.min(...p.stints.map((s) => s.from))})`;
    dupStat.disambiguated++;
  }
}
{
  const kept = players.filter((p) => !removed.has(p));
  players.length = 0;
  players.push(...kept);
}
log(`duplicates: ${JSON.stringify(dupStat)}`);

// ---------- 5. Fame: strict rank scale. Top 250 → 70–100, next 450 → 50–70, rest → 0–50 ----------
// notability = log(sitelinks) + honours (MVP, Finals MVP, titles, All-Star selections, scoring titles, DPOY, ROY, HOF)
// + longevity (distinct seasons played)
const W = { mvp: 25, 'finals-mvp': 12, champion: 6, 'all-star': 3, 'scoring-champ': 10, dpoy: 8, roy: 5, hof: 20 };
for (const p of players) {
  const years = new Set();
  for (const ys of seasonSet(p.stints).values()) for (const y of ys) years.add(y);
  p._seasons = years.size;
  p._score = 10 * Math.log10(1 + p._sitelinks) + p.honours.reduce((s, h) => s + (W[h.kind] ?? 0), 0) + 0.8 * years.size;
}
const ranked = [...players].sort((a, b) => b._score - a._score || b._sitelinks - a._sitelinks || a.name.localeCompare(b.name));
const N = ranked.length;
ranked.forEach((p, r) => {
  let f;
  if (r < 250) f = 70 + 30 * (1 - r / 250);
  else if (r < 700) f = 69.99 - 19.99 * ((r - 250) / 450);
  else f = 49.99 - 49.99 * ((r - 700) / (N - 700));
  p.fame = Math.round(f * 1000) / 1000;
});
for (const p of players) {
  delete p._sitelinks; delete p._score; delete p._seasons;
  if (p.extra.draft == null) delete p.extra.draft;
  if (p.extra.college == null) p.extra.college = null;
}
players.sort((a, b) => b.fame - a.fame || a.name.localeCompare(b.name));
writeFileSync(join(OUT, 'players.json'), JSON.stringify(players));
const ge = (t) => players.filter((p) => p.fame >= t).length;
log(`players: ${players.length}, fame>=70: ${ge(70)}, fame>=50: ${ge(50)}, dropped ${JSON.stringify(dropped)}, wikidata stints skipped (roster exists): ${wikidataSkipped}`);
log(`draft: ${players.filter((p) => p.extra.draft).length} players with a draft entry`);
