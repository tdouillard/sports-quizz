/* Extra honours and draft data from Wikipedia pages (all cached):
   - "<year> NBA All-Star Game" (1951–2026): players named in the roster sections → kind all-star
   - "<year> NBA draft" / "<year> BAA draft" (1947–2026): selections table, Pick + Player → extra.draft
   - "List of players in the Naismith Memorial Basketball Hall of Fame": inductees table → kind hof
   Each returned row carries the Wikipedia link title and, when given, the page-level name. QIDs are resolved
   through Wikipedia pageprops (redirects followed). */
import { wikitext, titlesToQids, log } from './lib.js';
import { tables, sections, links, plain, yearsOf } from './wikitext.js';

const notExist = (e) => /doesn't exist/.test(e.message);
async function page(title) {
  try { return await wikitext(title); } catch (e) { if (notExist(e)) return null; throw e; }
}
const playerLinkCell = (cell) => ({ name: cell.text.replace(/[*^†§~+]/g, '').trim(), title: cell.links[0] ?? null });

/** Resolve link titles to QIDs and attach `qid` to each row (rows without a link keep qid null). */
async function withQids(rows) {
  const map = await titlesToQids([...new Set(rows.map((r) => r.title).filter(Boolean))]);
  for (const r of rows) r.qid = r.title ? map[r.title] ?? null : null;
  return rows;
}

export async function fetchAllStars({ from = 1951, to = 2026 } = {}) {
  const rows = [];
  let pages = 0, missing = 0;
  for (let y = from; y <= to; y++) {
    const wt = await page(`${y} NBA All-Star Game`);
    if (!wt) { missing++; continue; }
    pages++;
    const seen = new Set();
    for (const s of sections(wt)) {
      if (!/^(roster|players|western conference|eastern conference|starters|reserves|west|east|all-star game)$/i.test(s.title.trim())) continue;
      for (const t of links(s.text)) {
        if (seen.has(t)) continue;
        seen.add(t);
        rows.push({ kind: 'all-star', year: y, title: t, name: t });
      }
    }
  }
  log(`  all-star pages: ${pages}, missing ${missing}, link rows ${rows.length}`);
  return withQids(rows);
}

export async function fetchDrafts({ from = 1947, to = 2026 } = {}) {
  const rows = [];
  const noPick = [];
  for (let y = from; y <= to; y++) {
    const wt = await page(y <= 1949 ? `${y} BAA draft` : `${y} NBA draft`);
    if (!wt) { noPick.push(`${y}:page`); continue; }
    let found = 0;
    for (const t of tables(wt)) {
      const hdr = t.rows.find((r) => r.cells.some((c) => /^Pick$/.test(c.text)) && r.cells.some((c) => /^Player$/.test(c.text)));
      if (!hdr) continue;
      const pickIdx = hdr.cells.findIndex((c) => /^Pick$/.test(c.text));
      const playerIdx = hdr.cells.findIndex((c) => /^Player$/.test(c.text));
      for (const r of t.rows) {
        const pick = parseInt(r.cells[pickIdx]?.text ?? '', 10);
        const cell = r.cells[playerIdx];
        if (!Number.isFinite(pick) || !cell || !cell.text) continue;
        const { name, title } = playerLinkCell(cell);
        rows.push({ kind: 'draft', year: y, pick, name, title });
        found++;
      }
    }
    if (!found) noPick.push(`${y}:no pick column`);
  }
  log(`  draft pages without usable pick data: ${noPick.length} (${noPick.slice(0, 8).join(', ')}${noPick.length > 8 ? ', …' : ''})`);
  return withQids(rows);
}

export async function fetchHof() {
  const wt = await wikitext('List of players in the Naismith Memorial Basketball Hall of Fame');
  const rows = [];
  for (const t of tables(wt)) {
    const hdr = t.rows.find((r) => r.cells.some((c) => /^Year$/.test(c.text)) && r.cells.some((c) => /^Inductees?$/.test(c.text)));
    if (!hdr) continue;
    const yIdx = hdr.cells.findIndex((c) => /^Year$/.test(c.text));
    const pIdx = hdr.cells.findIndex((c) => /^Inductees?$/.test(c.text));
    for (const r of t.rows) {
      const y = yearsOf(r.cells[yIdx]?.text ?? '')[0];
      const cell = r.cells[pIdx];
      if (!y || !cell || !cell.text) continue;
      const { name, title } = playerLinkCell(cell);
      rows.push({ kind: 'hof', year: y, name, title });
    }
  }
  log(`  hall of fame rows: ${rows.length}`);
  return withQids(rows);
}
