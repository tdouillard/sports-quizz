// Builds the "Fill the list" datasets from the cached Wikipedia list pages (see wikitable.mjs).
// Returns the parsed champion/finals rows so that build.mjs can reuse them for honours.
import { tables } from './wikitable.mjs';
import { clubEntry, norm } from './clubs-table.mjs';

const DASH = /[–—-]/;

// "1888–89" → 1889 ; "1946–1947" → 1947 ; "1929" → 1929 ; returns { label, end } or null.
export function seasonOf(text) {
  const t = String(text).replace(/ /g, ' ');
  let m = t.match(/(\d{4})\s*[–—-]\s*(\d{4}|\d{2})\b/);
  if (m) {
    const a = Number(m[1]);
    const end = m[2].length === 4 ? Number(m[2]) : Math.floor(a / 100) * 100 + Number(m[2]) + (Number(m[2]) < a % 100 ? 100 : 0);
    return { label: `${m[1]}–${m[2].length === 4 ? m[2].slice(2) : m[2]}`, end };
  }
  m = t.match(/\b(1[89]\d{2}|20\d{2})\b/);
  if (m) return { label: m[1], end: Number(m[1]) };
  return null;
}

// Club cell → name: drop title counts, dagger marks, sub-notes.
export function clubCell(s) {
  const name = String(s)
    .replace(/\b[a-z-]+\s*=\s*"[^"]*"/gi, '') // leftover attributes: group="nb"
    .replace(/\bgroup=\S*/gi, '')
    .replace(/\(\s*\d+\s*\)/g, '')
    .replace(/[†‡§*#]/g, '')
    .replace(/\[\[|\]\]/g, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/^\d{4}\s+/, '') // sort-key artefact "1945 Real Madrid"
    .replace(/^([A-Z]{2,3})\s+(?=[A-Z])/, '') // "ENG Blackpool"
    .replace(/\s+/g, ' ')
    .trim();
  return dedupeName(name); // "Paris Saint-Germain FC Paris Saint-Germain", "Manchester United F.C. Manchester United"
}

// "X Y Z Y" style artefacts (the page shows a link text plus a second name): keep the part before the repeated tail.
export function dedupeName(s) {
  const w = s.split(' ');
  for (let k = Math.floor(w.length / 2); k >= 1; k--) {
    if (w.slice(w.length - k).join(' ') === w.slice(0, k).join(' ')) {
      return w.slice(0, w.length - k).join(' ').replace(/\s+(FC|F\.C\.)$/, '').trim() || s;
    }
  }
  return s;
}

const BAD_CHAMP = /^(-|–|—|n\/a|none|no champion|suspended|title stripped|not held|dissolved)/i;
// A cell that still holds wikitext syntax, or a bare number (a count column read by mistake), is not a club name.
const JUNK = /[=|{}\[\]<>]/;
const isBad = (s) => !s || BAD_CHAMP.test(s) || s.length > 45 || JUNK.test(s) || /^\d+$/.test(s.trim())
  || /stripped|unresolved|no champions|suspended|dissolved|not awarded|title revoked|left unassigned/i.test(s);

// Header column finder (case-insensitive regex over header texts).
function col(header, re, exclude) {
  return header.findIndex((h, i) => re.test(h) && !(exclude && exclude.test(h)) && i >= 0);
}

// Champions tables (season, champion, runner-up): all tables with those three columns.
export function championRowsFrom(wikitext) {
  const rows = [];
  for (const t of tables(wikitext)) {
    const head = t.rows[0];
    if (!head || head.length < 3) continue;
    // season column: an exact header, or one that starts with "Season"/"Year" ("Winning seasons" is a count table)
    const s = col(head, /^(season|year|jahr|saison|année|campaign)$/i) !== -1
      ? col(head, /^(season|year|jahr|saison|année|campaign)$/i) : col(head, /^(season|year)\b/i);
    const c = col(head, /^(champions?|winners?|meister|vainqueurs?|champion)\b/i, /runner|second|finalist/i);
    // runner-up column, or a "<region> champions" column that plays the same role (1920s table)
    const r = col(head, /runner|second place|finalist/i) !== -1
      ? col(head, /runner|second place|finalist/i) : col(head, /\bchampions?$/i, /^(champions?|winners?)$/i);
    if (s < 0 || c < 0 || r < 0) continue;
    for (const row of t.rows.slice(1)) {
      if (row.length <= Math.max(s, c, r)) continue;
      if (/\d{4}[^,]*,\s*\d{4}/.test(row[s])) continue; // a list of seasons in one cell: not a season row
      const season = seasonOf(row[s]);
      const champion = clubCell(row[c]);
      const runner = clubCell(row[r]);
      if (!season || isBad(champion)) continue;
      rows.push({ season, champion, runner: isBad(runner) ? '' : runner });
    }
  }
  // dedupe identical seasons (some pages repeat a season in two tables)
  const seen = new Map();
  for (const r of rows) if (!seen.has(r.season.end)) seen.set(r.season.end, r);
  return [...seen.values()].sort((a, b) => a.season.end - b.season.end);
}

// UEFA Champions League / European Cup finals.
export function uclRowsFrom(wikitext) {
  const out = [];
  for (const t of tables(wikitext)) {
    const head = t.rows[0];
    if (!head) continue;
    const s = col(head, /^season$/i), w = col(head, /^winners?$/i), ru = col(head, /runner|finalist/i), sc = col(head, /^score$/i);
    if (s < 0 || w < 0 || ru < 0) continue;
    for (const row of t.rows.slice(1)) {
      const season = seasonOf(row[s] ?? '');
      const winner = clubCell(row[w] ?? ''), runner = clubCell(row[ru] ?? '');
      if (!season || isBad(winner) || !runner) continue;
      out.push({ season, winner, runner, score: sc >= 0 ? (row[sc] ?? '').replace(/[†‡§*]/g, '').replace(/\s+/g, ' ').trim() : '' });
    }
  }
  return out.sort((a, b) => a.season.end - b.season.end);
}

// Ballon d'Or: the "Year | Rank | Player | Team" table, rank 1st rows.
export function ballonRowsFrom(wikitext) {
  const out = [];
  for (const t of tables(wikitext)) {
    const head = t.rows[0];
    if (!head) continue;
    const y = col(head, /^year$/i), rk = col(head, /^rank$/i), pl = col(head, /^player$/i), tm = col(head, /^team$/i);
    if (y < 0 || rk < 0 || pl < 0) continue;
    for (const row of t.rows.slice(1)) {
      if ((row[rk] ?? '').trim() !== '1st') continue;
      const year = Number((row[y] ?? '').match(/\d{4}/)?.[0]);
      const player = clubCell(row[pl] ?? '');
      const club = clubCell(row[tm] ?? '');
      if (year && player) out.push({ year, player, club });
    }
  }
  return out.sort((a, b) => a.year - b.year);
}

// Finals with a winner column that holds a FIFA code (WC/Euro) → handled by caller with a code map.
export function finalsRowsFrom(wikitext, { codes = {} } = {}) {
  const out = [];
  for (const t of tables(wikitext)) {
    const head = t.rows[0];
    if (!head) continue;
    const y = col(head, /^year$/i), w = col(head, /^winners?$/i), ru = col(head, /runner|finalist/i);
    if (y < 0 || w < 0 || ru < 0) continue;
    const loc = col(head, /^(location|host)/i), venue = col(head, /^venue$/i);
    for (const row of t.rows.slice(1)) {
      const year = Number((row[y] ?? '').match(/\d{4}/)?.[0]);
      // cells hold a FIFA code ("URU"), a name ("Germany, West" from a sort template), or a code plus a
      // sort-key artefact ("ARG 1861"). Defunct sides have no code in Wikidata, so their name is used as written.
      const pick = (cell) => {
        const full = String(cell ?? '').trim();
        const t = full.split(/\s+/)[0];
        if (codes[t]) return codes[t];
        if (/^[A-Z]{3}$/.test(t)) return null; // unknown code: skip the row rather than guess
        if (full === 'Germany, West') return 'West Germany'; // sort key used by the page
        return full.replace(/\s+\d+$/, '') || null;
      };
      const win = pick(row[w]);
      const run = pick(row[ru]);
      if (!year || !win || !run) continue;
      const place = loc >= 0 ? row[loc] : venue >= 0 ? row[venue] : '';
      out.push({ year, winner: win, runner: run, place: place ?? '' });
    }
  }
  return out.sort((a, b) => a.year - b.year);
}

// FIFA code → country name, from the senior men's team label "<Country> national football team".
export function fifaNames(fifaJson) {
  const out = {};
  for (const [code, labels] of Object.entries(fifaJson)) {
    const senior = labels.find((l) => /national (association )?football team$|national team$/i.test(l)
      && !/women|under|olympic|youth|amateur|futsal|beach|paralympic|B team/i.test(l));
    if (!senior) continue;
    out[code] = senior
      .replace(/ men's national (association )?(football )?team$/i, '')
      .replace(/ national (association )?(football )?team$/i, '')
      .replace(/ national team$/i, '');
  }
  return out;
}

// Alias table for club names that appear in list pages (kept in clubs-table.mjs, plus a few list-only names).
export function clubAccept(name) {
  const e = clubEntry(name);
  const extra = [];
  if (e) extra.push(...e.aliases);
  // "Milan" must only fill AC Milan: clubEntry already maps it correctly.
  return [...new Set([name, ...extra])];
}

export const CHAMP_LISTS = {
  eng: { title: { en: 'English football champions', fr: "Champions d'Angleterre", de: 'Englische Fußballmeister' }, sub: { en: 'Football League and First Division' } },
  esp: { title: { en: 'Spanish football champions', fr: "Champions d'Espagne", de: 'Spanische Fußballmeister' } },
  ita: { title: { en: 'Italian football champions', fr: "Champions d'Italie", de: 'Italienische Fußballmeister' } },
  ger: { title: { en: 'German football champions', fr: "Champions d'Allemagne", de: 'Deutsche Fußballmeister' } },
  fra: { title: { en: 'French football champions', fr: 'Champions de France', de: 'Französische Fußballmeister' } },
};
export const CHAMP_HEAD = {
  en: ['Season', 'Champion', 'Runner-up'],
  fr: ['Saison', 'Champion', 'Finaliste'],
  de: ['Saison', 'Meister', 'Zweiter'],
};
