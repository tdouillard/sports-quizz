/* NBA champions per season from Wikipedia "List of NBA champions" (shared by build-lists and build-players).
   Winner = side with more wins in the Finals result ("4–2" → Western side won). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wikitext, CACHE } from './lib.js';
import { tables, yearsOf } from './wikitext.js';

const teamText = (s) => s.replace(/\([^()]*\)/g, '').replace(/[*^†§]/g, '').replace(/\s+/g, ' ').trim();

/** Franchise id for a name as it was at a season end year (year-aware: two "Baltimore Bullets"). */
export function teamFor(name, year) {
  const lineage = JSON.parse(readFileSync(join(CACHE, 'team-names.json'), 'utf8'));
  const cands = lineage.filter((n) => n.name === name);
  if (!cands.length) return null;
  const inYears = cands.filter((n) => n.from !== null && n.to !== null && year >= n.from && year <= n.to + 1);
  return (inYears[0] ?? cands.find((n) => n.from === null) ?? cands[0]).id;
}

export async function champions() {
  const t = tables(await wikitext('List of NBA champions')).sort((a, b) => b.rows.length - a.rows.length)[0];
  const out = [];
  for (const r of t.rows) {
    const ys = yearsOf(r.cells[0]?.text ?? '');
    if (!ys[0] || r.cells.length < 4) continue;
    const year = ys[0];
    // Columns: Year | Western champion | [Coach] | Result | Eastern champion | ... ; coach cells are sometimes
    // missing, so the result cell (a score like "4–2") is the anchor and the Eastern team follows it.
    const resIdx = r.cells.findIndex((c, i) => i >= 2 && /^\d\s*–\s*\d$/.test(c.text));
    if (resIdx < 0 || !r.cells[resIdx + 1]) throw new Error(`champions: no result cell for ${year}`);
    const result = r.cells[resIdx].text.match(/(\d)\D+(\d)/);
    const west = teamText(r.cells[1].text), east = teamText(r.cells[resIdx + 1].text);
    const westWins = +result[1] > +result[2];
    const winner = westWins ? west : east;
    const runner = westWins ? east : west;
    out.push({ year, winner, runner, winnerTeamId: teamFor(winner, year) });
  }
  return out;
}
