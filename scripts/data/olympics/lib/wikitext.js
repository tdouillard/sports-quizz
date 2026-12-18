/* Minimal, template-aware reader for the Wikipedia "List of Olympic medalists in …" pages.
   It is deliberately tolerant: each table row is split into cells; a cell holding athletes is a medal
   "slot"; the first three slots of a Games row are gold, silver, bronze (an empty "Not awarded" slot still
   counts). Athletes come from wikilinks, {{sortname}} and {{flagIOC…}} templates; NOC codes come from flag
   templates, from bare 3-letter templates ({{USA}}) or from a separate NOC-only cell (alpine style). */

const NOC_RE = /^[A-Z]{3}$/;

/** Remove comments and references, which only carry footnotes. */
export function stripNoise(s) {
  return s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*\/>/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '')
    .replace(/<br\s*\/?>/g, ' ');
}

/** Index just after the matching close of the bracket opened at `i` ('{{' or '[['). -1 if unbalanced. */
function matchClose(s, i) {
  let depth = 0;
  for (let k = i; k < s.length - 1; k++) {
    const two = s.substr(k, 2);
    if (two === '{{' || two === '[[') { depth++; k++; }
    else if (two === '}}' || two === ']]') { depth--; k++; if (depth === 0) return k + 1; }
  }
  return -1;
}

/** Split on a separator (e.g. '|' or '||') only at nesting depth 0 (outside [[ ]] and {{ }}). */
export function splitTop(s, sep) {
  const out = [];
  let depth = 0, start = 0;
  for (let k = 0; k < s.length; k++) {
    const two = s.substr(k, 2);
    if (two === '{{' || two === '[[') { depth++; k++; continue; }
    if (two === '}}' || two === ']]') { depth = Math.max(0, depth - 1); k++; continue; }
    if (depth === 0 && s.startsWith(sep, k)) { out.push(s.slice(start, k)); k += sep.length - 1; start = k + 1; }
  }
  out.push(s.slice(start));
  return out;
}

const YEAR_RE = /\b(1[89]\d\d|20[0-2]\d)\b/;
const sameText = (x) => x.replace(/'''?/g, '').trim();

/** Link target without anchor, first letter upper-cased (MediaWiki title rule). */
export function normTitle(t) {
  const x = t.replace(/#.*$/, '').replace(/_/g, ' ').trim();
  return x.charAt(0).toUpperCase() + x.slice(1);
}

/** Tokenise a cell into people / NOC codes in document order. */
export function cellTokens(text) {
  const toks = [];
  let k = 0;
  while (k < text.length) {
    const two = text.substr(k, 2);
    if (two === '{{') {
      const end = matchClose(text, k);
      if (end < 0) break;
      const inner = text.slice(k + 2, end - 2);
      k = end;
      const parts = splitTop(inner, '|').map((p) => p.trim());
      const name = parts[0];
      const params = parts.slice(1);
      const lname = name.toLowerCase().replace(/[\s_]/g, '');
      if (NOC_RE.test(name)) { toks.push({ t: 'noc', code: name }); continue; }
      if (lname === 'sortname' && params.length >= 2) {
        const title = `${params[0]} ${params[1]}`.replace(/\[\[|\]\]/g, '').trim();
        toks.push({ t: 'person', title, display: title });
        continue;
      }
      if (lname.startsWith('flag') && !lname.includes('team') && !lname.includes('icon')) {
        const code = params.find((p) => NOC_RE.test(p));
        const pp = params.find((p) => (p.includes('[[') || /[A-Za-z]{2,}/.test(p)) && !NOC_RE.test(p) && !/^(summer|winter)\b/i.test(p) && !/\d{4}/.test(p));
        const isAthlete = /athlete|medalist/i.test(lname);
        if (code) toks.push({ t: 'noc', code });
        if (isAthlete && pp) {
          const m = pp.match(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/);
          const title = m ? normTitle(m[1]) : pp.replace(/'''?/g, '').trim();
          if (title) toks.push({ t: 'person', title, display: m?.[2] ?? title, nocAttached: !!code });
        }
        continue;
      }
      if (lname.startsWith('flagicon') || lname.startsWith('flag')) continue;
      continue; // other templates (DetailsLink, efn, …) carry no athlete
    }
    if (two === '[[') {
      const end = matchClose(text, k);
      if (end < 0) break;
      const inner = text.slice(k + 2, end - 2);
      k = end;
      const bar = inner.indexOf('|');
      const target = bar < 0 ? inner : inner.slice(0, bar);
      const display = bar < 0 ? inner : inner.slice(bar + 1);
      if (/^(File|Image|Category|Wikipedia|Help):/i.test(target)) continue;
      // Edition / event / details links are not athletes.
      if (/Olympic|Summer|Winter|\bat the\b|\d{4}|\bGames\b|Paralympic/i.test(target)) continue;
      toks.push({ t: 'person', title: normTitle(target), display: sameText(display.replace(/\[\[|\]\]/g, '')) });
      continue;
    }
    k++;
  }
  return toks;
}

/** Athletes and NOC codes of one cell. A NOC token attaches to the preceding athlete when that one has none. */
export function cellInfo(raw) {
  const people = [];
  const nocs = [];
  let pending = null;
  for (const tok of cellTokens(raw)) {
    if (tok.t === 'person') {
      const p = { title: tok.title, display: tok.display, noc: null };
      if (tok.nocAttached) p.noc = 'ATTACHED';
      people.push(p);
      pending = p;
    } else if (tok.t === 'noc') {
      if (pending && !pending.noc) { pending.noc = tok.code; pending = null; }
      else nocs.push(tok.code);
    }
  }
  for (const p of people) if (p.noc === 'ATTACHED') p.noc = nocs.shift() ?? null;
  return { people, nocs, text: raw };
}

/** Cell text plus its rowspan / colspan (from the attribute prefix, e.g. `rowspan="2"|…`). */
function cellAttrs(p) {
  let attr = '', content = p;
  const bar = splitTop(p, '|');
  if (bar.length > 1 && /=/.test(bar[0]) && !/\[\[|\{\{/.test(bar[0])) { attr = bar[0]; content = bar.slice(1).join('|'); }
  return {
    raw: content,
    rowspan: +(attr.match(/rowspan\s*=\s*"?(\d+)/i)?.[1] ?? 1),
    colspan: +(attr.match(/colspan\s*=\s*"?(\d+)/i)?.[1] ?? 1),
  };
}

/**
 * Expand rowspan / colspan into a grid: each row becomes an array of { raw, inh } where `inh` marks a cell
 * carried down from a row above (same cell, not a new one). Keeping the column of each medal is what makes
 * the gold/silver/bronze order right in rowspan layouts (e.g. a tie spanning two rows).
 */
function expandGrid(rows) {
  const pend = {}; // column → { raw, left }
  return rows.map((row) => {
    const out = [];
    let col = 0;
    const fillPending = () => {
      while (pend[col]) {
        out[col] = { raw: pend[col].raw, inh: true };
        if (--pend[col].left <= 0) delete pend[col];
        col++;
      }
    };
    for (const c of row) {
      fillPending();
      for (let j = 0; j < c.colspan; j++) {
        out[col] = { raw: c.raw, inh: false, cont: j > 0 }; // cont: the same cell, further columns
        if (c.rowspan > 1) pend[col] = { raw: c.raw, left: c.rowspan - 1 };
        col++;
      }
    }
    fillPending();
    return Array.from(out, (x) => x ?? { raw: '', inh: false });
  });
}

/** Parse a `{| … |}` table body into grid rows of { raw, inh } cells. */
function parseTableRows(lines) {
  const rows = [];
  let row = null;
  let cell = null;
  const flushCell = () => { if (cell !== null && row) row.push(cell); cell = null; };
  for (const line of lines) {
    if (line.startsWith('|-')) { flushCell(); if (row) rows.push(row); row = []; continue; }
    if (line.startsWith('|+') || line.startsWith('{|') || line.startsWith('|}')) continue;
    if (line.startsWith('|') || line.startsWith('!')) {
      flushCell();
      row ??= [];
      const parts = splitTop(line.slice(1), '||');
      parts.forEach((p, idx) => {
        const c = cellAttrs(p);
        if (idx < parts.length - 1) row.push(c); else cell = c;
      });
      continue;
    }
    if (cell) cell.raw += '\n' + line;
  }
  flushCell();
  if (row) rows.push(row);
  return expandGrid(rows);
}

/**
 * Parse one medallist page. Returns records: { year, season, sex, event, position, people:[{title,display,noc}] }
 * `page` = { season: 'summer'|'winter', sex: "Men's"|"Women's"|null }.
 */
export function parseMedalistPage(wt, page) {
  const lines = stripNoise(wt).split('\n');
  const out = [];
  let sectionSex = page.sex ?? null;
  let event = null;
  let tableLines = null;
  let skip = false;
  let lastYear = null;
  const SKIP = /summary|medal leaders|multiple|see also|references|external links|notes|bibliography|medal table|records|hosts/i;
  for (const line of lines) {
    const h = line.match(/^(={2,6})\s*(.+?)\s*\1\s*$/);
    if (h && tableLines === null) {
      const level = h[1].length;
      const text = h[2].replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'''?/g, '').trim();
      if (level === 2) {
        event = null;
        sectionSex = /women/i.test(text) ? "Women's" : /\bmen\b|men's/i.test(text) ? "Men's" : page.sex ?? sectionSex;
        skip = SKIP.test(text);
      } else if (level === 3) {
        event = text;
        skip = skip || SKIP.test(text);
        if (/^(Men|Women)('s)?$/i.test(text)) { sectionSex = /women/i.test(text) ? "Women's" : "Men's"; event = null; }
      } else if (level >= 4 && !event) {
        event = text;
      }
      continue;
    }
    if (line.startsWith('{|')) { tableLines = []; continue; }
    if (line.startsWith('|}') && tableLines !== null) {
      const rows = parseTableRows(tableLines);
      tableLines = null;
      let prevEd = null; // Games of the previous row, for rowspan continuation rows
      if (!skip) for (const r of rows) {
        const rec = rowRecord(r, page, sectionSex, event ?? 'Tournament', prevEd);
        if (rec) { out.push(...rec.items); prevEd = { year: rec.year, season: rec.season }; }
      }
      continue;
    }
    if (tableLines !== null) tableLines.push(line);
  }
  return out;
}

/** One Games row → up to three position records. */
/** The exact event named by a row's "Details" link (e.g. "Women's artistic team all-around"), or null. */
export function detailsEvent(raw) {
  const tpl = raw.match(/\{\{\s*details\s*link\s*\|([^}]*)\}\}/i);
  const link = raw.match(/\[\[([^\]|]*\s[–-]\s[^\]|]*)\|[^\]]*Details/i);
  const text = tpl?.[1] ?? link?.[1] ?? null;
  if (!text) return null;
  const parts = text.split(/\s[–-]\s/);
  if (parts.length < 2) return null;
  const ev = parts.slice(1).join(' – ').replace(/'''?/g, '').trim();
  return ev || null;
}

function rowRecord(gridCells, page, sex, sectionEvent, prevEd) {
  const cellRaws = gridCells.map((c) => c.raw);
  const event = detailsEvent(cellRaws.join(' ')) ?? sectionEvent;
  const cells = gridCells.filter((c) => !c.cont).map((c) => ({ raw: c.raw, inh: c.inh, ...cellInfo(c.raw) }));
  let edIdx = -1, year = null, season = null;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i].people.length) continue;
    const m = cells[i].raw.match(/\b(\d{4})\s+(Summer|Winter)\b/) ?? cells[i].raw.match(/\b(\d{4})\b/);
    if (m && (/\bOlympic|Games|Summer|Winter|\[\[\d{4}|\[\[.*\d{4}/i.test(cells[i].raw) || /^\s*\d{4}/.test(cells[i].raw))) {
      edIdx = i; year = +m[1]; season = m[2] ? m[2].toLowerCase() : null; break;
    }
  }
  let startIdx = edIdx + 1;
  if (edIdx < 0) {
    // rowspan continuation: the Games cell belongs to the row above
    if (!prevEd || !cells.some((c) => c.people.length)) return null;
    year = prevEd.year; season = prevEd.season; startIdx = 0;
  }
  const rowText = cellRaws.join(' ');
  if (!season) {
    const s = rowText.match(/\b(Summer|Winter)\b/);
    season = s ? s[1].toLowerCase() : page.season;
  }
  // A slot is a medal column. Cells carried down from a row above (rowspan) still occupy their slot, so the
  // following new cells get the right position, but they are not emitted a second time.
  const slots = [];
  for (const c of cells.slice(startIdx)) {
    if (c.people.length) {
      const hasLink = c.people.some((p) => p.noc);
      slots.push({ people: c.people, nocs: hasLink ? [] : c.nocs, inh: c.inh });
    } else if (c.nocs.length && slots.length && slots[slots.length - 1].people.length) {
      if (c.inh) continue;
      const last = slots[slots.length - 1].people;
      const target = [...last].reverse().find((p) => !p.noc);
      if (target) target.noc = c.nocs[0];
    } else if (/not awarded|no (bronze|silver|gold)|not held|none awarded/i.test(c.raw) && !/\bdetails\b/i.test(c.raw)) {
      slots.push({ people: [], nocs: [], empty: true, inh: c.inh });
    }
  }
  const POS = ['gold', 'silver', 'bronze'];
  const items = [];
  slots.slice(0, 3).forEach((s, idx) => {
    if (s.inh || !s.people.length) return;
    for (const p of s.people) if (!p.noc && s.nocs.length) p.noc = s.nocs[0];
    items.push({ year, season, sex, event, position: POS[idx], people: s.people });
  });
  return { year, season, items, rawSlots: slots.length };
}
