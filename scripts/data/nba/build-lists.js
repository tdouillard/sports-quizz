/* Builds data/nba/lists.json ("Fill the list" lists) from Wikipedia tables.
   Every row comes from a fetched page; franchise names are matched to teams.json by name and year. */
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wikitext, OUT, CACHE, log } from './lib.js';
import { tables, yearsOf } from './wikitext.js';
import { champions, teamFor } from './champions.js';

const teams = JSON.parse(readFileSync(join(OUT, 'teams.json'), 'utf8'));
const nicknames = JSON.parse(readFileSync(join(CACHE, 'team-nicknames.json'), 'utf8'));

// strip "(1)", "(1, 0–1)", "*", "^" from a franchise cell
const teamText = (s) => s.replace(/\([^()]*\)/g, '').replace(/[*^†§]/g, '').replace(/\s+/g, ' ').trim();
const seasonLabel = (y) => `${y - 1}–${String(y).slice(2)}`;
/** Accepted answers for a franchise name at a time: the name itself plus the franchise nickname. */
function acceptFor(name, year) {
  const id = teamFor(name, year);
  const nick = id ? nicknames[id] : null;
  return [...new Set([name, nick].filter(Boolean))];
}
const bigTable = (wt) => tables(wt).sort((a, b) => b.rows.length - a.rows.length)[0];
const dataRows = (t) => t.rows.filter((r) => r.cells.length >= 2 && r.cells[0].text && !/^(Year|Season|Draft)$/.test(r.cells[0].text));
const col = (row, re) => row.cells.findIndex((c) => re.test(c.text));
const lists = [];
const minutesFor = (rows) => Math.max(3, Math.round(rows / 8));
const L = (id, title, headers, answerCol, rows) => lists.push({ id, title, headers, answerCol, minutes: minutesFor(rows.length), rows });

// ---------- 1. Champions (Wikipedia "List of NBA champions") ----------
{
  const ch = await champions();
  const rows = ch.map((c) => ({ cells: [String(c.year), c.winner, c.runner], accept: acceptFor(c.winner, c.year) }));
  log(`champions: ${rows.length} rows (${rows[0]?.cells[0]}–${rows.at(-1)?.cells[0]})`);
  L('nba-champions', { en: 'NBA champions', fr: 'Champions NBA', de: 'NBA-Meister' },
    { en: ['Year', 'Champion', 'Runner-up'], fr: ['Année', 'Champion', 'Finaliste'], de: ['Jahr', 'Meister', 'Finalist'] }, 1, rows);
}

// ---------- 2. Finals MVPs ----------
function awardList(id, page, title, headers, { seasonEnd = false } = {}) {
  return { id, page, title, headers, seasonEnd };
}
const AWARDS = [
  awardList('nba-finals-mvp', 'NBA Finals Most Valuable Player Award',
    { en: 'NBA Finals MVPs', fr: 'MVP des Finales NBA', de: 'NBA-Finals-MVPs' },
    { en: ['Year', 'Player', 'Team'], fr: ['Année', 'Joueur', 'Équipe'], de: ['Jahr', 'Spieler', 'Team'] }, { seasonEnd: true }),
  awardList('nba-mvp', 'NBA Most Valuable Player Award',
    { en: 'NBA regular-season MVPs', fr: 'MVP de la saison régulière NBA', de: 'NBA-MVPs (Hauptrunde)' },
    { en: ['Season', 'Player', 'Team'], fr: ['Saison', 'Joueur', 'Équipe'], de: ['Saison', 'Spieler', 'Team'] }),
  awardList('nba-roy', 'NBA Rookie of the Year Award',
    { en: 'NBA Rookies of the Year', fr: 'Rookies de l’année NBA', de: 'NBA-Rookies des Jahres' },
    { en: ['Season', 'Player', 'Team'], fr: ['Saison', 'Joueur', 'Équipe'], de: ['Saison', 'Spieler', 'Team'] }),
  awardList('nba-dpoy', 'NBA Defensive Player of the Year Award',
    { en: 'NBA Defensive Players of the Year', fr: 'Défenseurs de l’année NBA', de: 'NBA-Defensivspieler des Jahres' },
    { en: ['Season', 'Player', 'Team'], fr: ['Saison', 'Joueur', 'Équipe'], de: ['Saison', 'Spieler', 'Team'] }),
];
for (const a of AWARDS) {
  const wt = await wikitext(a.page);
  const t = bigTable(wt);
  // column indices from the header row (these tables have extra stat columns after "Team")
  const hdr = t.rows.find((r) => r.cells.some((c) => /^(Season|Year)$/.test(c.text)));
  const pIdx = hdr.cells.findIndex((c) => /^Player$/.test(c.text));
  const tIdx = hdr.cells.findIndex((c) => /^Team$/.test(c.text));
  if (pIdx < 0 || tIdx < 0) throw new Error(`${a.id}: Player/Team columns not found`);
  const rows = [];
  for (const r of dataRows(t)) {
    const ys = yearsOf(r.cells[0].text);
    if (!ys[0]) continue;
    const player = r.cells[pIdx]?.text.replace(/[*^†§]|\(\d\)/g, '').trim();
    if (!player) continue;
    const season = a.seasonEnd ? ys[0] : ys[0] + 1; // "1955" for MVP means 1955–56 (season end 1956)
    const teamName = teamText(r.cells[tIdx]?.text ?? '');
    const label = a.seasonEnd ? String(ys[0]) : seasonLabel(season);
    rows.push({ cells: [label, player, teamName], accept: [player] });
  }
  log(`${a.id}: ${rows.length} rows`);
  L(a.id, a.title, a.headers, 1, rows);
}

// ---------- 3. Scoring champions ----------
{
  const t = bigTable(await wikitext('List of NBA annual scoring leaders'));
  const rows = [];
  const hdr = t.rows.find((r) => r.cells.some((c) => /^Season$/.test(c.text)));
  const pIdx = hdr.cells.findIndex((c) => /^Player$/.test(c.text));
  const tIdx = hdr.cells.findIndex((c) => /^Team$/.test(c.text));
  for (const r of dataRows(t)) {
    const ys = yearsOf(r.cells[0].text);
    if (!ys[0]) continue;
    const player = r.cells[pIdx]?.text.replace(/[*^†§]|\(\d\)/g, '').trim();
    if (!player) continue;
    rows.push({ cells: [seasonLabel(ys[0] + 1), player, teamText(r.cells[tIdx]?.text ?? '')], accept: [player] });
  }
  log(`nba-scoring-champions: ${rows.length} rows`);
  L('nba-scoring-champions', { en: 'NBA scoring champions', fr: 'Meilleurs marqueurs NBA', de: 'NBA-Topscorer' },
    { en: ['Season', 'Player', 'Team'], fr: ['Saison', 'Joueur', 'Équipe'], de: ['Saison', 'Spieler', 'Team'] }, 1, rows);
}

// ---------- 4. First overall draft picks ----------
{
  const t = bigTable(await wikitext('List of first overall NBA draft picks'));
  const rows = [];
  for (const r of dataRows(t)) {
    const ys = yearsOf(r.cells[0].text);
    if (!ys[0]) continue;
    const team = teamText(r.cells[1].text);
    const player = ((r.cells[2]?.text || r.cells[2]?.links[0] || '')).replace(/[*^†§]/g, '').trim();
    if (!player) { log(`  draft ${ys[0]}: no player text`); continue; }
    rows.push({ cells: [String(ys[0]), team, player], accept: [player] });
  }
  log(`nba-first-picks: ${rows.length} rows`);
  L('nba-first-picks', { en: 'First overall NBA draft picks', fr: 'Premiers choix de la draft NBA', de: 'NBA-Draft: Nummer-1-Picks' },
    { en: ['Draft', 'Selected by', 'Player'], fr: ['Draft', 'Choisi par', 'Joueur'], de: ['Draft', 'Ausgewählt von', 'Spieler'] }, 2, rows);
}

// ---------- 5. Current franchises ----------
{
  const current = teams.filter((t) => t.active);
  const rows = current.map((t) => ({
    cells: [t.name, t.city, t.group === 'east' ? 'East' : 'West'],
    accept: [t.name, t.aliases[0], t.short].filter(Boolean),
  }));
  L('nba-franchises', { en: 'Current NBA franchises', fr: 'Franchises NBA actuelles', de: 'Aktuelle NBA-Franchisen' },
    { en: ['Team', 'City', 'Conference'], fr: ['Équipe', 'Ville', 'Conférence'], de: ['Team', 'Stadt', 'Konferenz'] }, 0, rows);
}

// fix the accept list of the "Champions" franchise rows (name + nickname only); strip accidental empty strings
for (const l of lists) for (const r of l.rows) r.accept = r.accept.filter(Boolean);
writeFileSync(join(OUT, 'lists.json'), JSON.stringify(lists));
log(`lists: ${lists.map((l) => `${l.id}(${l.rows.length})`).join(' ')}`);
