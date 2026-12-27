/* Validates data/<sport>/ and data/photos/ (or another root: node scripts/data/check.js tests/fixtures) against docs/DATA.md.
   Exit code 1 on any error. Usage: npm run check:data [-- <root>] [-- --sport nba]  (--sport skips the photos) */
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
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

/* Photo memory: data/photos/index.json and data/photos/img/<id>.webp (docs/DATA.md, "Photos").
   Only public domain or CC0 pictures are allowed: any other licence (CC BY, CC BY-SA, NC, ND…) is an error.
   The image files, the count and the size limits apply to the real data folder only: fixtures have a few entries and no images. */
const PHOTO_CATS = ['venue', 'athlete', 'action', 'equipment', 'place'];
const PHOTO_LANGS = ['en', 'fr', 'de'];
const PHOTO_LICENCE = /^(Public domain|Public Domain Mark( [\d.]+)?|PD(-[\w.-]+)?|CC0( [\d.]+)?)$/;
const PHOTO_MIN = 58, PHOTO_WARN = 150;
const PHOTO_FILE_MAX = 80 * 1024, PHOTO_TOTAL_MAX = 9 * 1024 * 1024;

function checkPhotos(real) {
  const tag = 'photos';
  const dir = join(base, 'photos');
  const file = join(dir, 'index.json');
  let photos;
  try { photos = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { err(tag, `index.json: ${e.message}`); return; }
  if (!Array.isArray(photos)) { err(tag, 'index.json must be an array'); return; }

  const ids = new Set();
  for (const ph of photos) {
    if (!ph || typeof ph !== 'object') { err(tag, `entry ${JSON.stringify(ph)} is not an object`); continue; }
    const where = `photo ${ph.id ?? JSON.stringify(ph).slice(0, 60)}`;
    if (typeof ph.id !== 'string' || !/^[a-z0-9-]+$/.test(ph.id)) err(tag, `${where}: id must be a slug [a-z0-9-]+`);
    else if (ids.has(ph.id)) err(tag, `${where}: duplicate id`);
    else ids.add(ph.id);
    if (!PHOTO_CATS.includes(ph.cat)) err(tag, `${where}: cat "${ph.cat}" not in ${PHOTO_CATS.join(', ')}`);
    for (const lang of PHOTO_LANGS) {
      if (typeof ph.name?.[lang] !== 'string' || !ph.name[lang].trim()) err(tag, `${where}: name.${lang} missing`);
    }
    const c = ph.credit;
    if (!c || typeof c !== 'object') { err(tag, `${where}: credit missing`); continue; }
    if (typeof c.author !== 'string' || !c.author.trim() || /[<>]/.test(c.author)) err(tag, `${where}: credit.author must be plain text (may be "Unknown")`);
    if (typeof c.licence !== 'string' || !PHOTO_LICENCE.test(c.licence)) {
      err(tag, `${where}: licence "${c.licence}" not allowed: only Public domain, PD-*, Public Domain Mark or CC0`);
    }
    if (!(c.licenceUrl === null || (typeof c.licenceUrl === 'string' && c.licenceUrl.startsWith('https://')))) {
      err(tag, `${where}: credit.licenceUrl must be null or an https URL`);
    }
    if (typeof c.source !== 'string' || !c.source.startsWith('https://commons.wikimedia.org/')) {
      err(tag, `${where}: credit.source must start with https://commons.wikimedia.org/`);
    }
  }

  if (real) {
    if (photos.length < PHOTO_MIN) err(tag, `only ${photos.length} photos (at least ${PHOTO_MIN} needed)`);
    else if (photos.length < PHOTO_WARN) warn(tag, `only ${photos.length} photos (want ≥ ${PHOTO_WARN})`);

    const img = join(dir, 'img');
    if (!existsSync(img)) { err(tag, 'img/ folder missing'); return; }
    let total = 0;
    for (const id of ids) {
      const f = join(img, `${id}.webp`);
      if (!existsSync(f)) { err(tag, `${id}: img/${id}.webp missing`); continue; }
      const size = statSync(f).size;
      total += size;
      if (size > PHOTO_FILE_MAX) err(tag, `img/${id}.webp is ${(size / 1024).toFixed(0)} KB (limit 80 KB)`);
      const head = readFileSync(f).subarray(0, 12);
      if (head.length < 12 || head.toString('ascii', 0, 4) !== 'RIFF' || head.toString('ascii', 8, 12) !== 'WEBP') {
        err(tag, `img/${id}.webp is not a WebP file`);
      }
    }
    for (const f of readdirSync(img)) {
      if (!f.endsWith('.webp') || !ids.has(f.slice(0, -5))) err(tag, `img/${f} has no entry in index.json`);
    }
    if (total > PHOTO_TOTAL_MAX) err(tag, `img/ is ${(total / 1e6).toFixed(1)} MB in total (limit 9 MB)`);
  }
  console.log(`[${tag}] ${photos.length} photos`);
}

const real = base === join(ROOT, 'data');
for (const s of SPORTS) {
  if (only && s !== only) continue;
  if (!existsSync(join(base, s))) { console.log(`[${s}] no data yet`); continue; }
  checkSport(s);
}
if (!only && existsSync(join(base, 'photos'))) checkPhotos(real);
console.log(errors ? `\n${errors} error(s), ${warnings} warning(s)` : `\nOK (${warnings} warning(s))`);
process.exit(errors ? 1 : 0);
