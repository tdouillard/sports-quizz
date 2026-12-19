/* Fill the list: pure logic, no DOM, no fetch (importable from Node tests).
   A List (docs/DATA.md) has rows. A row is filled when one of its accepted names, or its answer cell text,
   is typed. Matching uses norm() from engine/text.js: case, accents, punctuation and spacing never matter. */

import { norm } from '../../engine/text.js';
import { pick } from '../../engine/seed.js';

export const SQUARES = 10;

/** One list, chosen with the seeded rng (daily: the same list for everyone today). */
export function pickList(lists, rng) {
  if (!Array.isArray(lists) || lists.length === 0) throw new Error('fill-list: no list');
  return pick(rng, lists);
}

/** Map norm(name) → row indexes (ascending). Accepted names plus the answer cell's own text. */
export function buildIndex(list) {
  const index = new Map();
  list.rows.forEach((row, i) => {
    const names = [...(row.accept ?? []), row.cells?.[list.answerCol ?? 1]];
    for (const name of names) {
      const key = norm(name);
      if (!key) continue;
      const hits = index.get(key);
      if (!hits) index.set(key, [i]);
      else if (hits[hits.length - 1] !== i) hits.push(i);
    }
  });
  return index;
}

/** Game state: { list, index, found: Set<rowIndex> }. `found` (saved progress) keeps only valid row indexes. */
export function newGame(list, found = []) {
  const rows = list.rows.length;
  return {
    list,
    index: buildIndex(list),
    found: new Set(found.filter((i) => Number.isInteger(i) && i >= 0 && i < rows)),
  };
}

/**
 * Tries one typed answer. Fills every unfilled row that accepts it and returns their indexes (ascending).
 * Mutates state.found; returns [] when nothing new matches (already found rows never fill twice).
 */
export function tryAnswer(state, input) {
  const key = norm(input);
  if (!key) return [];
  const hits = state.index.get(key);
  if (!hits) return [];
  const fresh = hits.filter((i) => !state.found.has(i));
  for (const i of fresh) state.found.add(i);
  return fresh;
}

export const isWon = (state) => state.found.size === state.list.rows.length;

/* ----- autocomplete pool (pure: the sport data is passed in) -----
   The dropdown must not read as the answer key: answers are mixed with same-type distractors from the sport data. */

const DISTRACTOR_MIN_FAME = 50; // distractors are players a fan would plausibly name
const LINK_MIN_FAME = 60; // a club is "famous" when famous players (≥ this) played for it
const TOP_LEAGUES = new Set(['eng', 'esp', 'ita', 'ger', 'fra']);
const TEAM_POOL_MAX = 150; // big team pools (football: ~3,400 clubs) keep this many distractors…
const TEAM_POOL_ALL_BELOW = 400; // …smaller ones (NBA, LoL, Olympics) keep every active team
const byLabel = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

const namesOf = (x) => (x.names?.length ? x.names : [x.name]).filter(Boolean);
const nameSet = (items) => new Set(items.flatMap((it) => it.names.map((n) => norm(n))));

/** One group per distinct answer: label = the answer cell text (else first accepted name), names = all accepted names. */
export function answerGroups(list) {
  const ans = list.answerCol ?? 1;
  const groups = new Map();
  list.rows.forEach((row, i) => {
    const cell = String(row.cells?.[ans] ?? '').trim();
    const label = cell || String(row.accept?.[0] ?? '').trim();
    const key = norm(label);
    if (!key) return;
    if (!groups.has(key)) groups.set(key, { key, label, names: [], rows: [] });
    const g = groups.get(key);
    g.rows.push(i);
    for (const n of [cell, ...(row.accept ?? [])]) if (norm(n)) g.names.push(String(n).trim());
  });
  return [...groups.values()];
}

/** The answer type: the pool whose names cover at least half of the answers (null when none does). */
export function answerKind(groups, sets) {
  let best = null;
  let bestShare = 0;
  if (!groups.length) return null;
  for (const kind of Object.keys(sets)) {
    const hits = groups.filter((g) => g.names.some((n) => sets[kind].has(norm(n)))).length;
    const share = hits / groups.length;
    if (share >= 0.5 && share > bestShare) { best = kind; bestShare = share; }
  }
  return best;
}

/** Team fame 0–100: how many famous players (≥ LINK_MIN_FAME) had a stint there, relative to the most linked club. */
export function teamFame(players, teams) {
  const count = new Map();
  for (const p of players) {
    if ((p.fame ?? 0) < LINK_MIN_FAME) continue;
    for (const id of new Set((p.stints ?? []).map((s) => s.teamId))) count.set(id, (count.get(id) ?? 0) + 1);
  }
  const max = Math.max(1, ...count.values());
  return new Map(teams.map((tm) => [tm.id, Math.round((100 * (count.get(tm.id) ?? 0)) / max)]));
}

/** Team distractors: every active team in small sports; in big ones the top leagues and famously linked clubs, top 150. */
function teamDistractors(teamItems) {
  const active = teamItems.filter((tm) => tm.active);
  if (active.length <= TEAM_POOL_ALL_BELOW) return active;
  return active
    .filter((tm) => tm.top || tm.fame > 0)
    .sort((a, b) => (b.fame - a.fame) || (b.top - a.top) || byLabel(a, b))
    .slice(0, TEAM_POOL_MAX);
}

/** Countries named by the sport data (team.country, player.nationality). countryNames(code) → [display, …aliases]. */
function countryItems(data, countryNames) {
  if (!countryNames) return [];
  const codes = new Set();
  for (const tm of data.teams ?? []) if (tm.country) codes.add(String(tm.country).toLowerCase());
  for (const p of data.players ?? []) for (const c of p.nationality ?? []) codes.add(String(c).toLowerCase());
  return [...codes].map((code) => {
    const names = (countryNames(code) ?? []).filter(Boolean);
    return { id: `country:${code}`, label: names[0] ?? code.toUpperCase(), names: names.length ? names : [code.toUpperCase()], fame: 0 };
  });
}

/**
 * Autocomplete pool for one list. data = { players, teams } (loadSport shape). Items:
 * - answers: one per distinct answer, label = cell text, `rows` = the rows it fills (`id` = "a:<key>");
 * - distractors: same-type entries from the sport data, never sharing a name with an answer ("p:", "t:", "country:").
 * Type = answerKind(); unknown type → famous players and active teams. Sorted famous first, then by name.
 * Returns { kind, items }; items feed createSearch / searchItems.
 */
export function suggestionPool(list, data, { countryNames } = {}) {
  const players = data?.players ?? [];
  const teams = data?.teams ?? [];
  const answers = answerGroups(list);
  const fame = teamFame(players, teams);
  const playerItems = players.map((p) => ({ id: `p:${p.id}`, label: p.name, names: namesOf(p), fame: p.fame ?? 0 }));
  const teamItems = teams.map((tm) => ({
    id: `t:${tm.id}`, label: tm.name, names: namesOf(tm), fame: fame.get(tm.id) ?? 0,
    top: TOP_LEAGUES.has(tm.league) ? 1 : 0, active: tm.active !== false, key: norm(tm.name),
  }));
  const countries = countryItems({ teams, players }, countryNames);
  const kind = answerKind(answers, { players: nameSet(playerItems), teams: nameSet(teamItems), countries: nameSet(countries) });

  const famous = playerItems.filter((p) => p.fame >= DISTRACTOR_MIN_FAME);
  const clubs = teamDistractors(teamItems);
  let distractors = { players: famous, teams: clubs, countries }[kind] ?? [];
  if (!distractors.length) distractors = [...famous, ...clubs];

  // answers get the same fame as the entity they name, so they rank like the distractors (no pinning)
  const fameByName = new Map();
  for (const it of [...playerItems, ...teamItems]) for (const n of it.names) {
    const k = norm(n);
    fameByName.set(k, Math.max(fameByName.get(k) ?? 0, it.fame));
  }
  const answerItems = answers.map((g) => ({
    id: `a:${g.key}`, label: g.label, names: g.names, rows: g.rows,
    fame: Math.max(0, ...g.names.map((n) => fameByName.get(norm(n)) ?? 0)),
  }));
  const answerKeys = new Set(answerItems.flatMap((a) => a.names.map((n) => norm(n))));
  const others = distractors.filter((d) => !d.names.some((n) => answerKeys.has(norm(n))));

  const items = [...answerItems, ...others]
    .map((it) => ({ it, key: norm(it.label) }))
    .sort((a, b) => (b.it.fame - a.it.fame) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((x) => x.it);
  return { kind: kind ?? 'mixed', items };
}

/** Ids of answer items whose rows are all found: they leave the dropdown. */
export function doneSuggestionIds(items, found) {
  const done = new Set();
  for (const it of items) if (it.rows && it.rows.every((i) => found.has(i))) done.add(it.id);
  return done;
}

/** m:ss (minutes not padded), for share texts and summaries. */
export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** mm:ss (padded), for the countdown. */
export function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** A compact bar of SQUARES tiles, green share proportional to found/total. */
export function squares(found, total) {
  const on = total > 0 ? Math.round((SQUARES * found) / total) : 0;
  return '🟩'.repeat(on) + '⬛'.repeat(SQUARES - on);
}

/** Share text: "Daily Games · Fill the list <Sport> #<n>", then "<List> found/total ⏱ elapsed", then the bar. */
export function shareText({ sportLabel, puzzleNo, title, found, total, elapsedSec }) {
  return `Daily Games · Fill the list ${sportLabel} #${puzzleNo}\n${title} ${found}/${total} ⏱ ${formatTime(elapsedSec)}\n${squares(found, total)}`;
}
