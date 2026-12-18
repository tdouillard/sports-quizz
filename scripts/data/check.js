/* Validates data/<sport>/ (or another root: node scripts/data/check.js tests/fixtures) against docs/DATA.md.
   Exit code 1 on any error. Usage: npm run check:data [-- <root>] [-- --sport nba] */
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const only = args.includes('--sport') ? args[args.indexOf('--sport') + 1] : null;
const base = join(ROOT, args.find((a) => !a.startsWith('--') && a !== only) ?? 'data');
const SPORTS = ['nba', 'football', 'olympics', 'lol'];
const PREFIX = { nba: 'nba', football: 'fb', olympics: 'oly', lol: 'lol' };
const POS = {
  nba: ['G', 'F', 'C'], football: ['GK', 'DF', 'MF', 'FW'], lol: ['top', 'jungle', 'mid', 'bot', 'support'], olympics: null,
};
const HONOURS = {
  nba: ['champion', 'mvp', 'finals-mvp', 'all-star', 'roy', 'dpoy', 'scoring-champ', 'hof'],
  football: ['league-title', 'ucl', 'ballon-dor', 'world-cup', 'euro', 'copa-america', 'afcon', 'golden-boot', 'cup'],
  olympics: ['gold', 'silver', 'bronze'],
  lol: ['worlds', 'msi', 'regional-title', 'worlds-finals-mvp'],
};
const LIMITS = { 'players.json': 3 * 1024 * 1024, 'teams.json': 1024 * 1024 };

let errors = 0, warnings = 0;
const err = (sport, msg) => { errors++; if (errors <= 200) console.error(`✗ [${sport}] ${msg}`); };
const warn = (sport, msg) => { warnings++; if (warnings <= 50) console.warn(`! [${sport}] ${msg}`); };
const isCode = (c) => typeof c === 'string' && /^[a-z]{2}(-[a-z]{3})?$/.test(c);
const isHex = (c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);

function load(sport, file, required = true) {
  const p = join(base, sport, file);
  if (!existsSync(p)) { if (required) err(sport, `${file} missing`); return null; }
  if (LIMITS[file] && statSync(p).size > LIMITS[file]) err(sport, `${file} is ${(statSync(p).size / 1e6).toFixed(1)} MB (limit ${LIMITS[file] / 1e6} MB)`);
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { err(sport, `${file}: ${e.message}`); return null; }
}

function luminance(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

function checkSport(sport) {
  const pre = PREFIX[sport] + '-';
  const teams = load(sport, 'teams.json');
  const players = load(sport, 'players.json');
  const lists = load(sport, 'lists.json');
  const editions = sport === 'olympics' ? load(sport, 'editions.json') : null;
  if (!teams || !players) return;

  const teamIds = new Set();
  for (const t of teams) {
    const where = `team ${t.id ?? JSON.stringify(t).slice(0, 60)}`;
    if (!t.id?.startsWith(pre)) err(sport, `${where}: id must start with ${pre}`);
    if (teamIds.has(t.id)) err(sport, `${where}: duplicate id`);
    teamIds.add(t.id);
    if (!t.name) err(sport, `${where}: name missing`);
    if (!t.short || t.short.length > 4) err(sport, `${where}: short must be 1–4 chars`);
    if (!isCode(t.country)) err(sport, `${where}: country "${t.country}" is not an ISO code`);
    if (typeof t.lat !== 'number' || typeof t.lng !== 'number') err(sport, `${where}: lat/lng missing`);
    if (!Array.isArray(t.colours) || !t.colours.every(isHex)) err(sport, `${where}: colours must be two #rrggbb`);
    else if (contrast(t.colours[0], t.colours[1]) < 3) warn(sport, `${where}: low contrast colours ${t.colours.join(' / ')}`);
    if (!t.league) err(sport, `${where}: league missing`);
  }

  const ids = new Set();
  let famous = 0;
  for (const p of players) {
    const where = `player ${p.id ?? p.name}`;
    if (!p.id?.startsWith(pre)) err(sport, `${where}: id must start with ${pre}`);
    if (ids.has(p.id)) err(sport, `${where}: duplicate id`);
    ids.add(p.id);
    if (!p.name) err(sport, `${where}: name missing`);
    if (typeof p.fame !== 'number' || p.fame < 0 || p.fame > 100) err(sport, `${where}: fame must be 0–100`);
    if (p.fame >= 70) famous++;
    if (!Array.isArray(p.nationality) || !p.nationality.length || !p.nationality.every(isCode)) err(sport, `${where}: nationality must be ISO codes`);
    if (!Array.isArray(p.positions) || !p.positions.length) err(sport, `${where}: positions missing`);
    else if (POS[sport] && !p.positions.every((x) => POS[sport].includes(x))) err(sport, `${where}: positions ${p.positions} not in ${POS[sport]}`);
    if (!Array.isArray(p.stints)) err(sport, `${where}: stints missing`);
    else for (const s of p.stints) {
      if (!teamIds.has(s.teamId)) err(sport, `${where}: stint teamId ${s.teamId} not in teams.json`);
      if (typeof s.from !== 'number') err(sport, `${where}: stint from must be a year`);
      if (s.to != null && s.to < s.from) err(sport, `${where}: stint ${s.teamId} ends before it starts`);
    }
    for (const h of p.honours ?? []) {
      if (!HONOURS[sport].includes(h.kind)) err(sport, `${where}: honour kind ${h.kind}`);
      if (typeof h.year !== 'number') err(sport, `${where}: honour year`);
      if (h.teamId && !teamIds.has(h.teamId)) err(sport, `${where}: honour teamId ${h.teamId} unknown`);
      if (sport === 'olympics' && editions && !editions.some((e) => e.id === h.edition)) err(sport, `${where}: edition ${h.edition} unknown`);
    }
  }
  if (famous < 150) warn(sport, `only ${famous} players with fame ≥ 70 (want ≥ 150 for varied daily answers)`);

  if (lists) {
    if (lists.length < 6) warn(sport, `only ${lists.length} lists (want ≥ 6)`);
    for (const l of lists) {
      const where = `list ${l.id}`;
      if (!l.title?.en || !l.headers?.en) err(sport, `${where}: title/headers need en`);
      for (const row of l.rows ?? []) {
        if (!Array.isArray(row.cells) || row.cells.length !== l.headers.en.length) err(sport, `${where}: row ${JSON.stringify(row.cells)} has wrong cell count`);
        if (!row.accept?.length) err(sport, `${where}: row ${row.cells?.[0]} has no accept`);
      }
    }
  }
  console.log(`[${sport}] ${teams.length} teams, ${players.length} players (${famous} famous), ${lists?.length ?? 0} lists${editions ? `, ${editions.length} editions` : ''}`);
}

for (const s of SPORTS) {
  if (only && s !== only) continue;
  if (!existsSync(join(base, s))) { console.log(`[${s}] no data yet`); continue; }
  checkSport(s);
}
console.log(errors ? `\n${errors} error(s), ${warnings} warning(s)` : `\nOK (${warnings} warning(s))`);
process.exit(errors ? 1 : 0);
