/* Minimal wikitext helpers: parse "{| ... |}" tables into rows of cells,
   keeping the link targets of every cell so names can be matched to Wikipedia pages.
   Handles nested templates/links inside cells (a '|' inside [[...]] or {{...}} is not a separator). */

/** Expand the two templates that carry names and seasons in NBA tables:
    {{sortname|First|Last}} -> [[First Last|First Last]] and {{nbay|1955}} -> 1955. */
export function expand(s) {
  // season templates first (they may sit inside {{nowrap|…}}), then the wrappers, then names
  return stripTagRefs(s)
    .replace(/\{\{\s*(?:nbay|nbafy|nbaf|nbayf)\s*\|\s*(\d{4})[^{}]*\}\}/gi, (_, y) => y)
    .replace(/\{\{\s*(?:nowrap|nobr)\s*\|([^{}]*)\}\}/gi, '$1')
    .replace(/\{\{\s*sortname\s*\|([^|{}]*)\|([^|{}]*)[^{}]*\}\}/gi, (_, a, b) => `[[${a.trim()} ${b.trim()}|${a.trim()} ${b.trim()}]]`);
}

/** Remove balanced {{#tag:ref ...}} blocks (they can hold nested templates and links). */
export function stripTagRefs(s) {
  let out = '', i = 0;
  for (;;) {
    const j = s.indexOf('{{#tag:ref', i);
    if (j < 0) { out += s.slice(i); break; }
    out += s.slice(i, j);
    let depth = 0, k = j;
    for (; k < s.length; k++) {
      if (s[k] === '{' && s[k + 1] === '{') { depth++; k++; }
      else if (s[k] === '}' && s[k + 1] === '}') { depth--; k++; if (depth === 0) break; }
    }
    i = k + 1;
  }
  return out;
}

/** Split a string on a separator token, ignoring separators nested in {{ }} or [[ ]]. */
function splitTopLevel(s, sep) {
  const parts = [];
  let depth = 0, cur = '';
  for (let i = 0; i < s.length; ) {
    const two = s.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i += 2; continue; }
    if (two === '}}' || two === ']]') { depth = Math.max(0, depth - 1); cur += two; i += 2; continue; }
    if (depth === 0 && s.startsWith(sep, i)) { parts.push(cur); cur = ''; i += sep.length; continue; }
    cur += s[i]; i++;
  }
  parts.push(cur);
  return parts;
}

/** Remove attribute prefix "style=... | content" of a cell (only a single '|' at top level). */
function stripCellAttributes(cell) {
  const bits = splitTopLevel(cell, '|');
  if (bits.length > 1 && !/\[\[|\{\{/.test(bits[0])) return bits.slice(1).join('|');
  return cell;
}

/** Plain text of wikitext: templates and refs removed, links replaced by their label. */
export function plain(s) {
  let t = s;
  t = t.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');
  t = t.replace(/<!--[\s\S]*?-->/g, '');
  // remove templates (innermost first)
  let prev;
  do { prev = t; t = t.replace(/\{\{[^{}]*\}\}/g, ''); } while (t !== prev);
  t = t.replace(/\[\[(?:[^|\[\]]*\|)?([^\[\]]*)\]\]/g, '$1');
  t = t.replace(/'''?/g, '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '');
  return t.replace(/&nbsp;/g, ' ').replace(/&ndash;/g, '–').replace(/\s+/g, ' ').trim();
}

/** Link targets (article titles) found in a cell, in order. */
export function links(s) {
  const out = [];
  const re = /\[\[([^\[\]|]+)(?:\|[^\[\]]*)?\]\]/g;
  let m;
  while ((m = re.exec(s))) {
    const target = m[1].split('#')[0].trim();
    if (target && !/^(File|Image|Category):/i.test(target)) out.push(target);
  }
  return out;
}

/** Parse every wikitable in the text. Returns [{ rows: [{ cells: [{ text, links, raw }] }] }]. */
export function tables(wt) {
  const lines = wt.split('\n');
  const out = [];
  let cur = null, row = null;
  const pushCell = (raw, header) => {
    if (!row) { row = { cells: [], header }; }
    const content = expand(stripCellAttributes(raw.trim()));
    row.cells.push({ raw: content, text: plain(content), links: links(content), header });
  };
  for (const line of lines) {
    if (line.startsWith('{|')) { cur = { rows: [] }; row = null; out.push(cur); continue; }
    if (!cur) continue;
    if (line.startsWith('|}')) { if (row && row.cells.length) cur.rows.push(row); row = null; cur = null; continue; }
    if (line.startsWith('|-')) { if (row && row.cells.length) cur.rows.push(row); row = null; continue; }
    if (line.startsWith('|+') ) continue; // caption
    if (line.startsWith('|') || line.startsWith('!')) {
      const header = line.startsWith('!');
      const body = line.slice(1);
      const parts = splitTopLevel(body, header ? '!!' : '||');
      for (const p of parts) pushCell(p, header);
      continue;
    }
    // continuation line of the previous cell
    if (row && row.cells.length) {
      const last = row.cells[row.cells.length - 1];
      last.raw += '\n' + line;
      last.text = plain(last.raw);
      last.links = links(last.raw);
    }
  }
  return out;
}

/** Sections (== heading ==) of a page, with their text. */
export function sections(wt) {
  const parts = wt.split(/^(==+[^=\n]+==+)\s*$/m);
  const out = [{ title: '', text: parts[0] }];
  for (let i = 1; i < parts.length; i += 2) out.push({ title: parts[i].replace(/=/g, '').trim(), text: parts[i + 1] ?? '' });
  return out;
}

/** Parse a year range like "1947–1954" or "1948" into [from, to]. */
export function yearsOf(text) {
  const ys = [...text.matchAll(/(1[89]\d\d|20\d\d)/g)].map((m) => +m[1]);
  if (!ys.length) return [null, null];
  return [ys[0], ys[ys.length - 1]];
}
