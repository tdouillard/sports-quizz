// Stage 2 — offline. Turns the cached raw data into data/football/{teams,players,lists}.json.
// Run after collect (snapshot.mjs). Pure transforms: no network except the cached Wikipedia pages.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE, OUT, wikitext } from './lib.mjs';
import { LEAGUES, WIKI_PAGES } from './collect.mjs';
import { CLUB_TABLE, clubEntry, norm } from './clubs-table.mjs';
import { applyLeagueTitles } from './league-titles.mjs';
import {
  championRowsFrom, uclRowsFrom, ballonRowsFrom, finalsRowsFrom, clubAccept, CHAMP_LISTS, CHAMP_HEAD, fifaNames,
} from './lists-build.mjs';

const log = (...a) => console.error(...a);
// players.json must stay under 3 MiB: about 600 bytes per player, so ~4850 players after the score cut.
// 3 MiB limit (check.js): the league-title honours from league-titles.mjs add ~380 KB, so the cut moved from 4850 to 4400.
const MAX_PLAYERS = Number(process.env.FB_MAX ?? 4400);
const TODAY = '2026-12-18';
const snap = JSON.parse(readFileSync(join(CACHE, 'snapshot.json'), 'utf8'));
const { base, positions, awards, careers, clubRows, labelMap, iso } = snap;
const TOP_OF = {};
for (const [cc, ids] of Object.entries(LEAGUES)) for (const id of ids) TOP_OF[id] = cc;
const TOP5 = Object.keys(LEAGUES);
const COUNTRY_LEAGUE_NAME = { eng: 'England', esp: 'Spain', ita: 'Italy', ger: 'Germany', fra: 'France' };

const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const groupBy = (rows, key) => { const m = new Map(); for (const r of rows) { const k = r[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
const uniq = (a) => [...new Set(a.filter((x) => x !== undefined && x !== null && x !== ''))];

// ---- colours: WCAG contrast -------------------------------------------------
const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const DERIVED_BG = ['#1d3557', '#7b1e3a', '#0b5d3b', '#4a235a', '#1b4965', '#6b3e00', '#2f3e46', '#0e4d64', '#5c1a3b', '#1a5f5a', '#3d2b56', '#8a2b0f', '#24417a', '#2d4a22'];
// Keep the club's background colour but pick the text colour (white or black) that reads best, darkening the
// background step by step if neither reaches 4.5:1.
function readableFrom(hex) {
  let bg = hex;
  for (let step = 0; step < 12; step++) {
    for (const fg of ['#FFFFFF', '#000000']) if (contrast(bg, fg) >= 4.5) return [bg.toUpperCase(), fg];
    const n = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
    bg = '#' + n.map((v) => Math.round(v * 0.8).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  return ['#1D3557', '#FFFFFF'];
}
const hashStr = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
function derivedColours(name) {
  const bg = DERIVED_BG[hashStr(name) % DERIVED_BG.length];
  return [bg, '#FFFFFF'];
}

// ---- short codes: derived when not in the table ----------------------------
const STOP = new Set(['fc', 'cf', 'ac', 'as', 'ss', 'sc', 'sv', 'afc', 'de', 'del', 'the', 'club', 'calcio', 'sk', 'fk', 'us', 'ssc', 'cd', 'sd', 'ud', 'rc', 'rcd', 'og', 'ogc', 'bsc', 'tsg', 'vfb', 'vfl', 'sg', 'sp', 'spvgg', 'bv', 'tus', 'ssv', 'rb', 'sco', 'hsc', 'osc', 'lsc', 'losc']);
function deriveShort(name) {
  const words = norm(name).split(' ').filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w));
  if (!words.length) return name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]).join('').toUpperCase().padEnd(3, words[0][1] ?? 'X').slice(0, 3);
}

// ---- teams -------------------------------------------------------------------
// youth, reserve and B sides: "II", "B", "C", "U19", "Castilla", "Atlètic" (Barça B), "Primavera", …
const YOUTH = /\bII\b|\bB\b|\s[BC]$|\bU-?\d{2}\b|under-?\d{2}|youth|juvenil|reserves?\b|primavera|academy|jugend|juniors?\b|castilla|atl[eè]tic\b/i;
const countryOf = (cty) => {
  const lab = labelMap[cty];
  if (lab === 'England') return 'gb-eng';
  if (lab === 'Scotland') return 'gb-sct';
  if (lab === 'Wales') return 'gb-wls';
  if (lab === 'Northern Ireland') return 'gb-nir';
  return iso[cty] ?? null;
};

// country name → ISO code, from every country that has one (for entities without P297 but with the same name)
const normCountry = (s) => s.toLowerCase()
  .replace(/^(the )?(kingdom|republic|federal republic|principality|grand duchy|state|sultanate|emirate) (of )?(the )?/, '')
  .replace(/^the /, '').trim();
const isoByName = new Map();
for (const [q, code] of Object.entries(iso)) if (labelMap[q]) isoByName.set(normCountry(labelMap[q]), code);

const clubsById = groupBy(clubRows, 'c');
const clubInfo = new Map(); // QID → { name, national, youth, country, lat, lng, league, ... }
for (const [id, rows] of clubsById) {
  const name = rows.find((r) => r.cl)?.cl;
  if (!name) continue;
  const sports = uniq(rows.map((r) => labelMap[r.sport]));
  // national sides: "France national team", "France national under-16 association football team", …
  const national = sports.some((s) => /national (association )?(football|soccer) team/i.test(s))
    || /national (under-?\d+ )?(amateur )?(association )?(football|soccer)? ?team|national amateur|olympic (association )?(football )?team|beach soccer|national semi-professional|\bXI\b/i.test(name);
  const youth = YOUTH.test(name);
  const countries = uniq(rows.map((r) => countryOf(r.cty)));
  // fallbacks when the P17 country has no ISO code: same-name country with a code ("Kingdom of the Netherlands" →
  // "Netherlands"), else the city's country or the successor state (snapshot.clubIso)
  const byName = rows.map((r) => isoByName.get(normCountry(labelMap[r.cty] ?? ''))).find(Boolean);
  const country = countries[0] ?? byName ?? snap.clubIso?.[id] ?? null;
  const lgs = uniq(rows.map((r) => r.lg));
  const topLeague = lgs.map((l) => TOP_OF[l]).find(Boolean) ?? null;
  const coordWkt = uniq(rows.map((r) => r.coord))[0] ?? uniq(rows.map((r) => r.venue))[0] ?? uniq(rows.map((r) => r.cityc))[0] ?? null;
  let lat = null, lng = null;
  const m = coordWkt && coordWkt.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
  if (m) { lng = Number(m[1]); lat = Number(m[2]); }
  const inc = rows.find((r) => r.inc)?.inc;
  clubInfo.set(id, {
    id, name, national, youth, country, topLeague, lat, lng,
    founded: inc ? Number(inc.slice(0, 4)) : null,
    active: !rows.some((r) => r.dis),
    cityL: uniq(rows.map((r) => r.cityL))[0] ?? null,
    enTitles: uniq(rows.map((r) => r.enTitle)),
    sl: Math.max(...rows.map((r) => Number(r.sl) || 0)),
  });
}
const teamWithCoords = [...clubInfo.values()].filter((c) => c.lat != null);
const centroidOf = {};
for (const c of teamWithCoords) {
  const k = c.country ?? '??';
  (centroidOf[k] ??= []).push(c);
}
for (const k of Object.keys(centroidOf)) {
  const arr = centroidOf[k];
  centroidOf[k] = { lat: arr.reduce((s, c) => s + c.lat, 0) / arr.length, lng: arr.reduce((s, c) => s + c.lng, 0) / arr.length };
}

const teamIdUsed = new Map(); // QID → id
const idsTaken = new Set();
function teamIdFor(qid, name) {
  if (teamIdUsed.has(qid)) return teamIdUsed.get(qid);
  let id = `fb-${slug(name)}`;
  if (idsTaken.has(id)) id = `${id}-${qid.toLowerCase()}`;
  idsTaken.add(id);
  teamIdUsed.set(qid, id);
  return id;
}

const teamsOut = new Map(); // id → team object
let fallbackCoords = 0, fallbackColours = 0, unknownCountry = 0, badTableContrast = [];
function buildTeam(qid) {
  const c = clubInfo.get(qid);
  if (!c || c.national || c.youth) return null;
  if (teamsOut.has(teamIdFor(qid, c.name))) return teamsOut.get(teamIdFor(qid, c.name));
  const id = teamIdFor(qid, c.name);
  const entry = clubEntry(c.name) || c.enTitles.map((t) => clubEntry(t)).find(Boolean) || null;
  let [bg, fg] = [null, null];
  if (entry) {
    if (contrast(entry.bg, entry.fg) >= 4.5) [bg, fg] = [entry.bg, entry.fg];
    else { badTableContrast.push(`${entry.name} ${entry.bg}/${entry.fg}`); [bg, fg] = readableFrom(entry.bg); }
  }
  if (!bg) { [bg, fg] = derivedColours(c.name); fallbackColours++; }
  let lat = c.lat, lng = c.lng;
  if (lat == null) {
    const cen = centroidOf[c.country ?? '??'];
    lat = cen ? Number(cen.lat.toFixed(3)) : 0; lng = cen ? Number(cen.lng.toFixed(3)) : 0; fallbackCoords++;
  }
  // display name: table name, else the English Wikipedia title (shorter than some Wikidata labels), else the label
  const title = c.enTitles.map((t) => t.replace(/\s*\([^)]*\)\s*/g, '').trim()).find(Boolean);
  const displayName = entry?.name ?? title ?? c.name;
  const aliases = uniq([...(entry?.aliases ?? []), c.name, ...c.enTitles.map((t) => t.replace(/\s*\([^)]*\)\s*/g, '').trim())])
    .filter((a) => a && a !== displayName);
  const country = c.country ?? 'xx'; // 'xx' = unknown (no P297 code); counted in the report
  if (!c.country) unknownCountry++;
  const league = c.topLeague ?? 'other';
  const team = {
    id,
    name: displayName,
    short: entry?.short ?? deriveShort(displayName),
    aliases,
    country,
    city: c.cityL ?? null,
    lat: Number(lat.toFixed(3)), lng: Number(lng.toFixed(3)),
    colours: [bg, fg],
    founded: c.founded,
    league,
    group: country,
    active: c.active,
  };
  if (c.cityL) team.tags = [slug(c.cityL)];
  teamsOut.set(id, team);
  return team;
}

// ---- players ------------------------------------------------------------------
const POS_ORDER = ['GK', 'DF', 'MF', 'FW'];
function posCat(label) {
  const l = (label ?? '').toLowerCase();
  if (/goalkeeper/.test(l)) return 'GK';
  if (/back|defender|sweeper|libero|centre half/.test(l)) return 'DF';
  if (/winger|forward|striker|attacker|wing\b|second striker/.test(l)) return 'FW';
  if (/midfield|playmaker/.test(l)) return 'MF';
  return null;
}

const AWARD = [
  ['ballon-dor', (l) => norm(l) === 'ballon d or'],
  ['world-cup', (l) => /world cup/.test(l) && /winner|champion/.test(l) && !/golden|ball|boot/.test(l)],
  ['euro', (l) => /european championship|uefa euro/.test(l) && /winner|champion/.test(l) && !/golden/.test(l)],
  ['copa-america', (l) => /copa am/.test(l) && /winner|champion/.test(l)],
  ['afcon', (l) => /africa cup of nations/.test(l) && /winner|champion/.test(l)],
  ['ucl', (l) => /champions league|european cup/.test(l) && /winner|champion/.test(l) && !/runner/.test(l)],
  // league top scorers only: the European Golden Shoe/Boot and World Cup awards are excluded
  ['golden-boot', (l) => /golden boot|pichichi|capocannoniere|torsch|top scorer|top goalscorer|meilleur buteur/.test(l) && !/world cup|european|europe|euro\b/.test(l)],
  ['league-title', (l) => /premier league|la liga|primera division|serie a|bundesliga|ligue 1|first division/.test(l) && /champion|winner|title/.test(l) && !/golden|top/.test(l)],
];
const awardKind = (l) => { const lc = (l ?? '').toLowerCase(); const hit = AWARD.find(([, f]) => f(lc)); return hit ? hit[0] : null; };
const LEAGUE_CC = (l) => {
  const x = (l ?? '').toLowerCase();
  if (/premier league|first division/.test(x)) return 'eng';
  if (/la liga|primera/.test(x)) return 'esp';
  if (/serie a/.test(x)) return 'ita';
  if (/bundesliga/.test(x)) return 'ger';
  if (/ligue 1/.test(x)) return 'fra';
  return null;
};

// Champion tables per country → team names by season end year (for honours' teamId).
const champByCc = {};
for (const cc of TOP5) champByCc[cc] = await (async () => championRowsFrom(await wikitext(WIKI_PAGES[cc])))();
const uclRows = uclRowsFrom(await wikitext(WIKI_PAGES.ucl));
const uclByYear = new Map(uclRows.map((r) => [r.season.end, r]));

// Team lookup by normalised name (for champion/UCL winners named on Wikipedia).
const teamByNorm = new Map();
function teamFromName(name) {
  const n = norm(name);
  if (!n) return null;
  if (teamByNorm.has(n)) return teamByNorm.get(n);
  return null;
}
// Pre-index: all clubs seen in careers (filled below).

const ttl = (y) => (y == null ? 9999 : y);
const seasonFrom = (s) => { if (!s) return null; const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)); return m >= 6 ? y + 1 : y; };
const seasonTo = (s) => (s ? Number(s.slice(0, 4)) : null);

const baseBy = groupBy(base, 'p');
const posBy = groupBy(positions, 'p');
const awardBy = groupBy(awards, 'p');
const careerBy = groupBy(careers, 'p');

// Build every career club first, so honours can resolve winner teams regardless of player order.
for (const r of careers) buildTeam(r.club);

const cands = [];
const playerIdsUsed = new Map();
let nopos = 0, nonat = 0, nostint = 0;

for (const [pid, rows] of baseBy) {
  const name = rows.find((r) => r.pl)?.pl ?? snap.names?.[pid];
  if (!name) continue;
  const sl = Math.max(...rows.map((r) => Number(r.sl) || 0));
  const bdate = rows.find((r) => r.b)?.b;
  let born = null;
  if (bdate) {
    const d = bdate.slice(0, 10);
    born = d.endsWith('-01-01') ? d.slice(0, 4) : d;
  }
  const heightRaw = rows.find((r) => r.h)?.h;
  const heightCm = heightRaw ? (Number(heightRaw) < 3 ? Math.round(Number(heightRaw) * 100) : Math.round(Number(heightRaw))) : null;
  const scs = uniq(rows.map((r) => r.sc)).map((q) => countryOf(q)).filter(Boolean);
  const cits = uniq(rows.map((r) => r.cit)).map((q) => countryOf(q)).filter(Boolean);
  const nationality = uniq(scs.length ? scs : cits);
  if (!nationality.length) { nonat++; continue; }
  const aliases = uniq([...rows.map((r) => r.nick), ...rows.map((r) => r.pseud), ...rows.map((r) => r.short), ...rows.map((r) => r.bn)])
    .filter((a) => a && norm(a) !== norm(name));
  const pos = uniq((posBy.get(pid) ?? []).map((r) => posCat(labelMap[r.pos])));
  let positions_ = POS_ORDER.filter((p) => pos.includes(p));
  if (!positions_.length) { positions_ = ['MF']; nopos++; }
  cands.push({ pid, name, sl, born, heightCm, nationality, aliases, positions: positions_, dod: rows.find((r) => r.dod)?.dod ?? null });
}
log(`players with names+nationality: ${cands.length} (dropped no-nationality ${nonat}, positions defaulted ${nopos})`);

const playersOut = [];
const usedPlayerIds = new Set();
const honourStats = { total: 0, skipped_team: 0, fromSquads: 0, uclUnmatched: 0, by: {} };
const anomalies = { futureStart: 0, futureEnd: 0, beforeAge15: 0, duplicate: 0, overlappingNonLoan: 0 };

// Wikipedia honours (see honours.mjs): pid → [{ kind, year }]
const hraw = JSON.parse(readFileSync(join(CACHE, 'honours-raw.json'), 'utf8'));
const squadHon = new Map();
const addSquad = (pid, kind, year) => { if (!squadHon.has(pid)) squadHon.set(pid, []); squadHon.get(pid).push({ kind, year }); };
for (const x of hraw.wc) for (const pid of x.pids) addSquad(pid, 'world-cup', x.year);
for (const x of hraw.euro) for (const pid of x.pids) addSquad(pid, 'euro', x.year);
for (const x of hraw.ucl) for (const pid of x.pids) addSquad(pid, 'ucl', x.year);
log(`squad honour links: ${[...squadHon.values()].flat().length} for ${squadHon.size} candidate pids`);
// coverage per UCL final: line-up players in our pool, and how many of them got the honour
const poolIds = new Set(base.map((r) => r.p));
const uclCover = new Map(hraw.ucl.map((x) => [x.year, { year: x.year, lineup: x.pids.length, inPool: x.pids.filter((p) => poolIds.has(p)).length, matched: 0 }]));
for (const c of cands) {
  const crow = careerBy.get(c.pid) ?? [];
  // clubs: drop national teams and youth/reserve sides
  const rowsClub = crow.filter((r) => { const ci = clubInfo.get(r.club); return ci && !ci.national && !ci.youth; });
  const natRows = crow.filter((r) => { const ci = clubInfo.get(r.club); return ci && ci.national; });
  const stints = [];
  for (const r of rowsClub) {
    const team = buildTeam(r.club);
    if (!team) continue;
    const from = seasonFrom(r.from);
    if (from == null || from > 2027) continue; // Wikidata has a few future-dated statements (bad data)
    let to = r.to ? seasonTo(r.to) : null;
    if (to != null && to < from) to = from; // data error on Wikidata: keep the stint, end it at its start
    const loan = r.acqL ? /loan/i.test(r.acqL) : false;
    stints.push({ teamId: team.id, qid: r.club, from, to, loan, num: r.num ? Number(r.num) : null, apps: r.apps ? Number(r.apps) : 0, goals: r.goals ? Number(r.goals) : 0, fromRaw: r.from, toRaw: r.to });
  }
  stints.sort((a, b) => a.from - b.from || ttl(a.to) - ttl(b.to));
  // fill missing ends from the next stint; last open stint is current only if recent and alive
  for (let i = 0; i < stints.length; i++) {
    const s = stints[i];
    if (s.to != null) continue;
    const next = stints[i + 1];
    if (next) s.to = Math.max(s.from, next.from);
    // open stint with no end date: current if it began in the last ~6 seasons and the player is alive
    else s.to = (s.from >= 2021 && !c.dod) ? null : s.from;
  }
  // merge consecutive stints at the same club
  const merged = [];
  for (const s of stints) {
    const last = merged[merged.length - 1];
    if (last && last.teamId === s.teamId && (last.to == null || s.from <= last.to + 1)) {
      last.to = last.to == null || s.to == null ? null : Math.max(last.to, s.to);
      last.loan = last.loan && s.loan;
      last.apps += s.apps; last.goals += s.goals;
      last.num ??= s.num;
    } else merged.push({ ...s });
  }
  // sanity rules (counted, see the report): no future dates, no stints before age 15, no exact duplicates
  let stintsF = merged.filter((s) => s.teamId);
  const birthY = c.born ? Number(c.born.slice(0, 4)) : null;
  stintsF = stintsF.filter((s) => {
    // a start date after today (2026-12-18) is a pre-announced move, not a career fact yet
    if (s.from > 2027 || (s.fromRaw && s.fromRaw.slice(0, 10) > TODAY)) { anomalies.futureStart++; return false; }
    if (birthY && s.from < birthY + 15) { anomalies.beforeAge15++; return false; }
    return true;
  });
  for (const s of stintsF) if (s.to != null && s.to > 2027) { s.to = null; anomalies.futureEnd++; }
  const seenStint = new Set();
  stintsF = stintsF.filter((s) => {
    const k = `${s.teamId}|${s.from}|${s.to}|${s.loan}`;
    if (seenStint.has(k)) { anomalies.duplicate++; return false; }
    seenStint.add(k);
    return true;
  });
  // overlapping full-season stints at two clubs, neither a loan: kept (transfers can overlap), but counted
  const endOf = (s) => s.to ?? 2027;
  let overlapped = false;
  for (let i = 0; i < stintsF.length; i++) for (let j = i + 1; j < stintsF.length; j++) {
    const a = stintsF[i], b = stintsF[j];
    if (a.teamId !== b.teamId && !a.loan && !b.loan && a.from < endOf(b) && b.from < endOf(a) && Math.min(endOf(a), endOf(b)) - Math.max(a.from, b.from) >= 1) overlapped = true;
  }
  if (overlapped) anomalies.overlappingNonLoan++;
  const finalStints = stintsF;
  const inTop5 = finalStints.some((s) => { const t = teamsOut.get(s.teamId); return t && TOP5.includes(t.league); });
  if (!finalStints.length || !inTop5) { nostint++; continue; }

  // honours from Wikidata awards
  const honours = [];
  for (const a of awardBy.get(c.pid) ?? []) {
    const kind = awardKind(a.awl);
    if (!kind) continue;
    const yRaw = a.y585 ?? a.y580;
    const year = yRaw ? Number(yRaw.slice(0, 4)) : null;
    if (!year) continue;
    const h = { kind, year };
    if (kind === 'league-title' || kind === 'ucl') {
      let tid = null;
      if (kind === 'ucl') {
        const w = uclByYear.get(year);
        const nm = w?.winner;
        tid = nm ? (teamByNormFromTable(nm)) : null;
      } else {
        const cc = LEAGUE_CC(a.awl);
        const w = cc && champByCc[cc].find((r) => r.season.end === year);
        tid = w ? teamByNormFromTable(w.champion) : null;
      }
      if (!tid) { honourStats.skipped_team++; continue; }
      // the honour is only kept if the player was at that club in that season
      const covered = finalStints.some((s) => s.teamId === tid && s.from <= year && ttl(s.to) >= year);
      if (!covered) { honourStats.skipped_team++; continue; }
      h.teamId = tid;
    }
    honours.push(h);
  }
  // squad / lineup honours (Wikipedia): world-cup and euro from winning squads, ucl from final line-ups
  for (const s of squadHon.get(c.pid) ?? []) {
    if (s.kind !== 'ucl') { honours.push({ kind: s.kind, year: s.year }); honourStats.fromSquads++; continue; }
    const w = uclByYear.get(s.year);
    // the winning club may exist as several Wikidata items with the same name: take the player's own stint at one of them
    const sameClub = w ? teamIdsFor(w.winner) : [];
    const st = finalStints.find((x) => sameClub.includes(x.teamId) && x.from <= s.year && ttl(x.to) >= s.year);
    if (!st) { honourStats.uclUnmatched++; continue; } // the player was not at the winning club that season
    honours.push({ kind: 'ucl', year: s.year, teamId: st.teamId });
    honourStats.fromSquads++;
    if (uclCover.has(s.year)) uclCover.get(s.year).matched++;
  }
  const seen = new Set();
  const honoursU = honours.filter((h) => { const k = `${h.kind}|${h.year}|${h.teamId ?? ''}`; if (seen.has(k)) return false; seen.add(k); return true; });
  for (const h of honoursU) { honourStats.total++; honourStats.by[h.kind] = (honourStats.by[h.kind] ?? 0) + 1; }

  // stats (Wikidata qualifiers P1350/P1351 on P54)
  const stats = {};
  const apps = rowsClub.reduce((s, r) => s + (r.apps ? Number(r.apps) : 0), 0);
  const goals = rowsClub.reduce((s, r) => s + (r.goals ? Number(r.goals) : 0), 0);
  const caps = natRows.reduce((s, r) => s + (r.apps ? Number(r.apps) : 0), 0);
  const intl = natRows.reduce((s, r) => s + (r.goals ? Number(r.goals) : 0), 0);
  if (apps) stats.apps = apps;
  if (goals) stats.goals = goals;
  if (caps) stats.caps = caps;
  if (intl) stats.intlGoals = intl;

  // shirt number: the most frequent number on club rows
  const count = new Map();
  for (const r of rowsClub) if (r.num) count.set(r.num, (count.get(r.num) ?? 0) + 1);
  const number = count.size ? Number([...count.entries()].sort((a, b) => b[1] - a[1])[0][0]) : null;

  let id = `fb-${slug(c.name)}`;
  if (usedPlayerIds.has(id)) id = `${id}-${c.pid.toLowerCase()}`;
  usedPlayerIds.add(id);
  const p = {
    id,
    name: c.name,
    aliases: c.aliases,
    fame: 0,
    nationality: c.nationality,
    born: c.born,
    positions: c.positions,
  };
  if (c.heightCm) p.heightCm = c.heightCm;
  if (number) p.number = number;
  p.stints = finalStints.map((s) => {
    const o = { teamId: s.teamId, from: s.from, to: s.to };
    if (s.loan) o.loan = true;
    return o;
  });
  if (honoursU.length) p.honours = honoursU;
  if (Object.keys(stats).length) p.stats = stats;
  // notability score: Wikipedia reach (log of sitelinks), weighted honours, longevity and matches
  const HW = { 'ballon-dor': 60, 'world-cup': 40, euro: 25, ucl: 25, 'copa-america': 20, afcon: 15, 'league-title': 8, 'golden-boot': 10 };
  const honourPts = honoursU.reduce((s, h) => s + (HW[h.kind] ?? 0), 0);
  const careerYears = finalStints.reduce((s, x) => s + Math.max(0, (x.to ?? x.from) - x.from + 1), 0);
  p._score = 12 * Math.log(1 + c.sl) + honourPts + Math.min(25, careerYears * 0.6) + Math.min(20, (stats.apps ?? 0) / 40) + Math.min(20, (stats.caps ?? 0) / 8);
  p._pid = c.pid;
  playersOut.push(p);
}

// all team ids whose name (or alias) is the given club name, e.g. "Benfica" → the S.L. Benfica items
function teamIdsFor(name) {
  const e = clubEntry(name);
  const keys = new Set((e ? e.aliases : [name]).map(norm));
  return [...teamsOut.values()].filter((t) => keys.has(norm(t.name)) || t.aliases.some((a) => keys.has(norm(a)))).map((t) => t.id);
}

function teamByNormFromTable(name) {
  // Champions/UCL winners named on Wikipedia → one of our teams (by table entry or exact name)
  const e = clubEntry(name);
  const keys = e ? e.aliases : [name];
  for (const k of keys) {
    const n = norm(k);
    const hit = [...teamsOut.values()].find((t) => norm(t.name) === n || t.aliases.some((a) => norm(a) === n));
    if (hit) return hit.id;
  }
  return null;
}

// keep the most notable players (size limit: players.json must stay under 3 MB)
playersOut.sort((a, b) => b._score - a._score);
const kept = playersOut.slice(0, MAX_PLAYERS);
const dropped = playersOut.length - kept.length;
// fame by rank (strict scale, decided for the daily games): rank 0 → 100, rank 300 → 70, rank 900 → 50, last → 0.
// Ties are impossible up to one decimal place: a steady linear scale inside each band.
const fameOf = (r) => (r <= 300 ? 100 - (30 * r) / 300
  : r <= 900 ? 70 - (20 * (r - 300)) / 600
  : Math.max(0, (50 * (kept.length - 1 - r)) / Math.max(1, kept.length - 901)));
kept.forEach((p, r) => { p.fame = Math.round(fameOf(r) * 10) / 10; });
for (const p of kept) { delete p._score; delete p._pid; if (!p.aliases.length) delete p.aliases; }
playersOut.length = 0;
playersOut.push(...kept);
log(`players kept ${kept.length}, cut by score ${dropped}`);

// ---- lists -----------------------------------------------------------------
const lists = [];
const rowFor = (cells, accept, extra = {}) => ({ cells, accept, ...extra });
const minutesFor = (n) => Math.max(3, Math.round(n / 8));
for (const cc of TOP5) {
  const rows = champByCc[cc];
  const meta = CHAMP_LISTS[cc];
  lists.push({
    id: `fb-champions-${cc}`,
    title: meta.title,
    headers: { en: CHAMP_HEAD.en, fr: CHAMP_HEAD.fr, de: CHAMP_HEAD.de },
    answerCol: 1,
    minutes: minutesFor(rows.length),
    rows: rows.map((r) => rowFor([r.season.label, r.champion, r.runner], clubAccept(r.champion))),
  });
}
{
  const rows = uclRows;
  lists.push({
    id: 'fb-ucl-finals',
    title: { en: 'European Cup / Champions League winners', fr: 'Vainqueurs de la Coupe d\'Europe / Ligue des champions', de: 'Sieger des Europapokals / der Champions League' },
    headers: { en: ['Season', 'Winner', 'Runner-up', 'Score'], fr: ['Saison', 'Vainqueur', 'Finaliste', 'Score'], de: ['Saison', 'Sieger', 'Finalist', 'Ergebnis'] },
    answerCol: 1,
    minutes: minutesFor(rows.length),
    rows: rows.map((r) => rowFor([r.season.label, r.winner, r.runner, r.score], clubAccept(r.winner))),
  });
}
{
  const bd = ballonRowsFrom(await wikitext(WIKI_PAGES.bdo));
  lists.push({
    id: 'fb-ballon-dor',
    title: { en: "Ballon d'Or winners", fr: "Lauréats du Ballon d'Or", de: "Ballon-d'Or-Gewinner" },
    headers: { en: ['Year', 'Winner', 'Club'], fr: ['Année', 'Lauréat', 'Club'], de: ['Jahr', 'Sieger', 'Verein'] },
    answerCol: 1,
    minutes: minutesFor(bd.length),
    rows: bd.map((r) => rowFor([String(r.year), r.player, r.club], uniq([r.player, ...(playersOut.find((p) => norm(p.name) === norm(r.player))?.aliases ?? [])]))),
  });
}
// World Cup and Euro finals: winners/runners-up are FIFA codes on Wikipedia; mapped by the codes table below.
// FIFA code → country name: the senior men's team label "<Country> national football team".
const wcCodes = fifaNames(JSON.parse(readFileSync(join(CACHE, 'fifa-codes.json'), 'utf8')));
log(`fifa codes usable: ${Object.keys(wcCodes).length}`);
{
  const wc = finalsRowsFrom(await wikitext(WIKI_PAGES.wc), { codes: wcCodes });
  lists.push({
    id: 'fb-world-cup-finals',
    title: { en: 'FIFA World Cup finals', fr: 'Finales de la Coupe du monde de football', de: 'WM-Endspiele' },
    headers: { en: ['Year', 'Winner', 'Runner-up', 'Host'], fr: ['Année', 'Vainqueur', 'Finaliste', 'Pays hôte'], de: ['Jahr', 'Sieger', 'Finalist', 'Gastgeber'] },
    answerCol: 1,
    minutes: minutesFor(wc.length),
    rows: wc.map((r) => rowFor([String(r.year), r.winner, r.runner, r.place.split(',').pop().trim()], uniq([r.winner]))),
  });
}
{
  const eu = finalsRowsFrom(await wikitext(WIKI_PAGES.euro), { codes: wcCodes });
  lists.push({
    id: 'fb-euro-finals',
    title: { en: 'UEFA European Championship finals', fr: 'Finales du Championnat d\'Europe de football', de: 'EM-Endspiele' },
    headers: { en: ['Year', 'Winner', 'Runner-up', 'Host'], fr: ['Année', 'Vainqueur', 'Finaliste', 'Pays hôte'], de: ['Jahr', 'Sieger', 'Finalist', 'Gastgeber'] },
    answerCol: 1,
    minutes: minutesFor(eu.length),
    rows: eu.map((r) => rowFor([String(r.year), r.winner, r.runner, r.place.split(',').pop().trim()], uniq([r.winner]))),
  });
}

for (const [key, id, en, fr, de] of [
  ['afcon', 'fb-afcon-finals', 'Africa Cup of Nations finals', 'Finales de la Coupe d\'Afrique des nations', 'Endspiele des Afrikacups'],
  ['copa', 'fb-copa-america-finals', 'Copa América finals', 'Finales de la Copa América', 'Endspiele der Copa América'],
]) {
  const rows = finalsRowsFrom(await wikitext(WIKI_PAGES[key]), { codes: wcCodes });
  if (rows.length < 3) { log(`list ${id}: only ${rows.length} rows parsed, skipped`); continue; }
  lists.push({
    id,
    title: { en, fr, de },
    headers: { en: ['Year', 'Winner', 'Runner-up', 'Host'], fr: ['Année', 'Vainqueur', 'Finaliste', 'Pays hôte'], de: ['Jahr', 'Sieger', 'Finalist', 'Gastgeber'] },
    answerCol: 1,
    minutes: minutesFor(rows.length),
    rows: rows.map((r) => rowFor([String(r.year), r.winner, r.runner, r.place.split(',').pop().trim()], uniq([r.winner]))),
  });
}

// ---- write ----------------------------------------------------------------------
const usedTeams = new Set();
for (const p of playersOut) for (const s of p.stints) usedTeams.add(s.teamId);
for (const p of playersOut) for (const h of p.honours ?? []) if (h.teamId) usedTeams.add(h.teamId);
const teamsFinal = [...teamsOut.values()].filter((t) => usedTeams.has(t.id)).sort((a, b) => a.id.localeCompare(b.id));

mkdirSync(OUT, { recursive: true });
// FB_LISTS_ONLY=1: write lists.json only (teams.json / players.json stay as they are on disk; the league-title
// step below then re-derives the honours from the new lists, using the players.json already on disk).
if (!process.env.FB_LISTS_ONLY) {
  writeFileSync(join(OUT, 'teams.json'), JSON.stringify(teamsFinal));
  writeFileSync(join(OUT, 'players.json'), JSON.stringify(playersOut));
}
writeFileSync(join(OUT, 'lists.json'), JSON.stringify(lists));

log(`teams ${teamsFinal.length}, players ${playersOut.length}, lists ${lists.length} (rows ${lists.reduce((s, l) => s + l.rows.length, 0)})`);
log(`fallback colours ${fallbackColours}, fallback coords ${fallbackCoords}, unknown country ${unknownCountry}, table colour contrast issues ${badTableContrast.length}`, badTableContrast.slice(0, 5));
log(`honours ${honourStats.total} by kind ${JSON.stringify(honourStats.by)}, skipped (team not resolvable) ${honourStats.skipped_team}, squad links used ${honourStats.fromSquads}, ucl not at winning club ${honourStats.uclUnmatched}`);
log(`stint anomalies fixed/counted: ${JSON.stringify(anomalies)}`);
// UCL coverage per final (line-up players in the pool → matched to the winning club)
const cover = [...uclCover.values()].sort((a, b) => a.year - b.year);
log(`UCL finals: ${cover.length}; coverage (year: lineup / in pool / matched):`);
log(cover.map((c) => `${c.year}:${c.lineup}/${c.inPool}/${c.matched}`).join('  '));
log(`finals with < 9 matched: ${cover.filter((c) => c.matched < 9).map((c) => `${c.year}(${c.matched})`).join(', ') || 'none'}`);
// world-cup / euro squads, before and after the matching change (distinct pool players + linked entries)
try {
  const before = JSON.parse(readFileSync(join(CACHE, 'honours-raw-before.json'), 'utf8'));
  const stat = (h, k) => { const pids = h[k].flatMap((x) => x.pids.filter((p) => poolIds.has(p))); return `${new Set(pids).size} players / ${pids.length} links`; };
  log(`world-cup squads before: ${stat(before, 'wc')}; after: ${stat(hraw, 'wc')}`);
  log(`euro squads before: ${stat(before, 'euro')}; after: ${stat(hraw, 'euro')}`);
  log(`UCL line-ups before: ${stat(before, 'ucl')}; after: ${stat(hraw, 'ucl')}`);
} catch (e) { log('before/after comparison unavailable:', e.message); }
log(`players with honours: ${playersOut.filter((p) => p.honours?.length).length}, by kind: ${JSON.stringify(Object.fromEntries(['world-cup', 'euro', 'ucl', 'ballon-dor', 'golden-boot', 'league-title'].map((k) => [k, playersOut.filter((p) => p.honours?.some((h) => h.kind === k)).length])))}`);
log(`players dropped (no stint in top-5 league or no stint) ${nostint}`);

// ---- post-step: league titles from the champion lists (squad membership, see league-titles.mjs) ----------
const lt = applyLeagueTitles(OUT);
log(`league-title honours: ${lt.report.added} derived from ${lt.report.resolved}/${lt.report.rows} champion rows; ${lt.report.unresolved.length} rows without a pool club, ${lt.report.ambiguous.length} ambiguous`);
