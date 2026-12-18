/* Answer matching: case, accents, punctuation and spacing never matter ("Mbappe" = "Mbappé", "o'neal" = "O’Neal").
   Pure module, importable from Node tests. */

const SPECIAL = { ß: 'ss', ø: 'o', Ø: 'o', æ: 'ae', Æ: 'ae', œ: 'oe', Œ: 'oe', ł: 'l', Ł: 'l', đ: 'd', Đ: 'd', ı: 'i', þ: 'th' };

export function norm(s) {
  return String(s ?? '')
    .replace(/[ßøØæÆœŒłŁđĐıþ]/g, (c) => SPECIAL[c])
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`´.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** True when the input equals one of the names (after norm). */
export function matchesAny(input, names) {
  const n = norm(input);
  return n.length > 0 && names.some((x) => norm(x) === n);
}

/**
 * Search ranking for autocomplete. items: [{ names: string[], fame?: number, … }].
 * Score: exact > starts with > a word starts with > contains. Ties: higher fame first. Returns at most `limit` items.
 */
export function searchItems(query, items, { limit = 8, exclude } = {}) {
  const q = norm(query);
  if (!q) return [];
  const scored = [];
  for (const item of items) {
    if (exclude && exclude.has(item.id)) continue;
    let best = 0;
    for (const name of item.names) {
      const n = item._n?.get(name) ?? norm(name);
      let s = 0;
      if (n === q) s = 4;
      else if (n.startsWith(q)) s = 3;
      else if (n.split(' ').some((w) => w.startsWith(q))) s = 2;
      else if (q.length >= 3 && n.includes(q)) s = 1;
      if (s > best) best = s;
      if (best === 4) break;
    }
    if (best) scored.push([best, item.fame ?? 0, item]);
  }
  scored.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  return scored.slice(0, limit).map((x) => x[2]);
}
