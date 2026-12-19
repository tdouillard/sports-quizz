// Minimal wikitext table reader for the Wikipedia list pages (en). Returns tables as arrays of rows,
// each row an array of cleaned cell strings. Header rows (colspan) are kept with a single cell.

// Strip markup from a wikitext fragment: refs, efn, templates (keep sensible args), links, bold/italic.
export function clean(s) {
  let t = s;
  t = t.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');
  t = t.replace(/<br\s*\/?>/gi, ' / ').replace(/<[^>]+>/g, '');
  // innermost templates first
  for (let i = 0; i < 6; i++) {
    t = t.replace(/\{\{(?!\{)([^{}]*)\}\}/g, (_, body) => {
      const parts = body.split('|').map((p) => p.trim());
      const name = parts[0].toLowerCase();
      // {{#tag:ref|…|group="nb"}} is a footnote: its last argument ("group=…") must not leak into a cell
      if (/^(efn|sfn|cite|refn|notetag|note|#tag)/.test(name)) return '';
      if (['small', 'center', 'nowrap', 'nobr', 'sort', 'abbr', 'flagu', 'sortname', 'fb', 'lang', 'dagger', 'flagicon', 'flag', 'flagdeco', 'ill', 'font', 'color', 'fb-rt'].includes(name)) {
        if (name === 'dagger') return '†';
        if (name === 'fb' || name === 'fb-rt') return parts[1] ?? ''; // national team code; trailing number is a sort key
        if (name === 'sortname') return [parts[1], parts[2]].filter(Boolean).join(' ');
        if (name === 'flagicon' || name === 'flag' || name === 'flagu' || name === 'flagdeco') return parts[1] ? parts[1] : '';
        if (name === 'abbr') return parts[1] ?? '';
        if (name === 'lang') return parts[2] ?? '';
        // {{sort|key|display}}: the key is the readable name ("Germany, West") unless it is a number
        if (name === 'sort') return /^\d+$/.test(parts[1] ?? '') ? (parts[2] ?? '') : (parts[1] || parts[2] || '');
        if (name === 'ill') return parts[1] ?? '';
        const last = parts.slice(1).filter((p) => !/=/.test(p));
        return last.join(' ');
      }
      if (name.startsWith('nowrap') || name.startsWith('small')) return parts.slice(1).join(' ');
      return parts.length > 1 ? parts[parts.length - 1] : '';
    });
  }
  t = t.replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '');
  t = t.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1');
  t = t.replace(/\[https?:[^\s\]]+ ([^\]]+)\]/g, '$1').replace(/\[https?:[^\]]*\]/g, '');
  t = t.replace(/'{2,}/g, '').replace(/&nbsp;/g, ' ').replace(/&ndash;|–/g, '–').replace(/&amp;/g, '&');
  return t.replace(/\s+/g, ' ').trim();
}

// Split a cell line like `style="x" | content` into content (only if the part before a single | looks like attributes).
function stripAttrs(line) {
  // Split on single '|' not inside [[ ]] or {{ }} (templates are already simplified by `clean`).
  let depth = 0, out = '';
  const parts = [];
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (line.startsWith('[[', i)) depth++;
    if (line.startsWith(']]', i)) depth = Math.max(0, depth - 1);
    if (line.startsWith('{{', i)) depth += 0.5;
    if (line.startsWith('}}', i)) depth = Math.max(0, depth - 0.5);
    if (c === '|' && depth === 0) { parts.push(out); out = ''; continue; }
    out += c;
  }
  parts.push(out);
  if (parts.length === 2 && /=/.test(parts[0]) && !/\[\[/.test(parts[0])) return parts[1];
  return line;
}

export function tables(wikitext) {
  const out = [];
  const lines = wikitext.split('\n');
  let cur = null, row = null;
  const flushRow = () => { if (cur && row && row.length) cur.rows.push(row); row = null; };
  for (let raw of lines) {
    const line = raw.trimEnd();
    if (line.startsWith('{|')) { cur = { rows: [] }; out.push(cur); row = null; continue; }
    if (!cur) continue;
    if (line.startsWith('|}')) { flushRow(); cur = null; continue; }
    if (line.startsWith('|-')) { flushRow(); row = []; continue; }
    if (line.startsWith('|+') || line.startsWith('|+')) continue;
    if (line.startsWith('!') || line.startsWith('|')) {
      if (!row) row = [];
      const isHeader = line.startsWith('!');
      const body = line.slice(1);
      const sep = isHeader ? /!!|\|\|/ : /\|\|/;
      const pieces = body.split(sep);
      for (const p of pieces) {
        const content = stripAttrs(p.startsWith('|') ? p.slice(1) : p);
        const colspan = /colspan/.test(p) ? true : false;
        row.push({ text: clean(content), header: isHeader, colspan });
      }
    } else if (row && line.trim()) {
      // continuation of a multi-line cell
      const last = row[row.length - 1];
      if (last) last.text = clean(last.text + ' ' + line);
    }
  }
  flushRow();
  return out.map((t) => ({
    rows: t.rows.map((r) => r.map((c) => c.text)),
    // keep header-ish single-cell rows (section titles) marked
    sections: t.rows.filter((r) => r.length === 1 && r[0].text !== undefined).map((r) => r[0].text),
  }));
}
