/* Connections: puzzle generation, guess checking, progress and share text. Pure (no DOM, no fetch).
   Randomness only through the rng passed in (ctx.rng), so the daily grid is the same for everyone.

   Puzzle: { sport, fameFloor, groups: [{ key, kind, arg, level, ids: [4 ids], fame }], ids: [16 ids in initial order] }
   groups are sorted by difficulty: groups[i].level === i + 1 (1 = easiest, yellow).
   State (saved for daily): { order: [16 ids], solved: [group indices], guesses: [[group indices sorted]], mistakes, lost }. */

import { shuffle } from '../../engine/seed.js';
import { attributesOf, keyOf, KIND_BASE } from './categories.js';
import { sportById } from '../../registry.js';

export const GROUP_SIZE = 4;
export const GROUPS = 4;
export const MAX_MISTAKES = 4;
/** Fame floors tried in order: prefer famous names, relax only when the data is too small. */
export const FAME_STEPS = [65, 55, 40, 0];
const ATTEMPTS = 400;
/** At most this many categories of one kind in a puzzle (keeps the four groups varied). */
const MAX_PER_KIND = 2;
/** Emoji per difficulty level, for share texts. */
export const LEVEL_EMOJI = ['🟨', '🟩', '🟦', '🟪'];

/**
 * Players eligible at a fame floor, with the categories they belong to.
 * Returns { players: [player], cats: Map<key, { key, kind, arg, members: [id] }>, keysOf: Map<id, Set<key>> }.
 */
export function buildIndex(data, sport, minFame = 0) {
  const players = (data.players ?? []).filter((p) => (p.fame ?? 0) >= minFame);
  const cats = new Map();
  const keysOf = new Map();
  for (const p of players) {
    const keys = new Set();
    for (const a of attributesOf(sport, data, p)) {
      const key = keyOf(a);
      if (keys.has(key)) continue;
      keys.add(key);
      let c = cats.get(key);
      if (!c) { c = { key, kind: a.kind, arg: a.arg, members: [] }; cats.set(key, c); }
      c.members.push(p.id);
    }
    keysOf.set(p.id, keys);
  }
  return { players, cats, keysOf, byId: new Map(players.map((p) => [p.id, p])) };
}

/** Does this player match exactly one of the chosen category keys? (the fairness rule) */
export function matchCount(keysOf, playerId, keys) {
  const have = keysOf.get(playerId);
  let n = 0;
  for (const k of keys) if (have?.has(k)) n++;
  return n;
}

/**
 * Generates a puzzle from the data. Returns null when even the most relaxed pass cannot find four fair groups
 * (the page then shows a "not enough data" notice).
 */
export function makePuzzle(data, rng, sport = data.sport) {
  for (const fameFloor of FAME_STEPS) {
    const idx = buildIndex(data, sport, fameFloor);
    const cands = [...idx.cats.values()].filter((c) => c.members.length >= GROUP_SIZE);
    if (cands.length < GROUPS) continue;
    for (let i = 0; i < ATTEMPTS; i++) {
      const puzzle = attempt(cands, idx, rng, sport);
      if (puzzle) return { ...puzzle, fameFloor };
    }
  }
  return null;
}

function attempt(cands, idx, rng, sport) {
  // 1. choose four categories, varied kinds, at most one 'both'
  const chosen = [];
  const perKind = new Map();
  for (const c of shuffle(rng, cands)) {
    if (chosen.length === GROUPS) break;
    const n = perKind.get(c.kind) ?? 0;
    if (n >= MAX_PER_KIND) continue;
    if (c.kind === 'both' && n >= 1) continue;
    chosen.push(c);
    perKind.set(c.kind, n + 1);
  }
  if (chosen.length < GROUPS) return null;

  // 2. a player may only fill a group if they match no other chosen category (strict, across all four)
  const keys = chosen.map((c) => c.key);
  const groups = chosen.map((c) => {
    const exclusive = c.members.filter((id) => matchCount(idx.keysOf, id, keys) === 1);
    return { c, exclusive };
  });
  if (groups.some((g) => g.exclusive.length < GROUP_SIZE)) return null;

  // 3. pick four names per group, rate the group, sort by difficulty
  const built = groups.map(({ c, exclusive }) => {
    const ids = shuffle(rng, exclusive).slice(0, GROUP_SIZE);
    const fame = ids.reduce((s, id) => s + (idx.byId.get(id)?.fame ?? 0), 0) / GROUP_SIZE;
    const score = (KIND_BASE[c.kind] ?? 2) + (100 - fame) / 25;
    return { key: c.key, kind: c.kind, arg: c.arg, ids, fame: Math.round(fame), score };
  });
  built.sort((a, b) => a.score - b.score || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const groupsOut = built.map((g, i) => ({ key: g.key, kind: g.kind, arg: g.arg, level: i + 1, ids: g.ids, fame: g.fame }));
  const ids = shuffle(rng, groupsOut.flatMap((g) => g.ids));
  return { sport, groups: groupsOut, ids };
}

/** Index of each tile id → group index (or -1). */
export function groupIndexOf(puzzle) {
  const m = new Map();
  puzzle.groups.forEach((g, gi) => g.ids.forEach((id) => m.set(id, gi)));
  return m;
}

/** Initial progress for a new game. */
export function initState(puzzle) {
  return { order: puzzle.ids.slice(), solved: [], guesses: [], mistakes: 0, lost: false };
}

export const isOver = (puzzle, state) => state.lost || state.solved.length === puzzle.groups.length;

/**
 * Checks one submission (4 tile ids). Returns { state, outcome, group } where outcome is
 * 'correct' | 'one-away' | 'wrong' | 'ignored'. Pure: the given state is not mutated.
 */
export function submitGuess(puzzle, state, ids) {
  if (isOver(puzzle, state) || ids.length !== GROUP_SIZE) return { state, outcome: 'ignored', group: null };
  const gi = groupIndexOf(puzzle);
  const counts = new Array(puzzle.groups.length).fill(0);
  for (const id of ids) {
    const g = gi.get(id);
    if (g != null) counts[g]++;
  }
  const best = Math.max(...counts);
  const group = best === GROUP_SIZE ? counts.indexOf(GROUP_SIZE) : null;
  const sorted = ids.map((id) => gi.get(id)).sort((a, b) => a - b);
  const next = { ...state, guesses: [...state.guesses, sorted] };

  if (group != null) {
    if (state.solved.includes(group)) return { state, outcome: 'ignored', group: null };
    next.solved = [...state.solved, group];
    return { state: next, outcome: 'correct', group };
  }
  next.mistakes = state.mistakes + 1;
  next.lost = next.mistakes >= MAX_MISTAKES;
  return { state: next, outcome: best === GROUP_SIZE - 1 ? 'one-away' : 'wrong', group: null };
}

/** Share text: header, then one line of emoji squares per submission (by the true group of each name). */
export function shareText(puzzle, state, { puzzleNo }) {
  const name = sportById(puzzle.sport)?.name?.en ?? puzzle.sport;
  const header = `Daily Games · Connections ${name} #${puzzleNo}`;
  const rows = state.guesses.map((g) => g.map((gi) => LEVEL_EMOJI[gi] ?? '⬜').join(''));
  return [header, ...rows].join('\n');
}

/** The finished result for ctx.finish / ctx.showFinished. Only a win records a numeric score. */
export function buildResult(puzzle, state, { puzzleNo }) {
  const won = !state.lost && state.solved.length === puzzle.groups.length;
  return {
    won,
    score: won ? String(state.mistakes) : 'X',
    numeric: won ? state.mistakes : null,
    higherIsBetter: false,
    shareText: shareText(puzzle, state, { puzzleNo }),
  };
}

/** Checks that a puzzle is fair: 16 distinct names, 4 groups of 4, each name matches exactly one group. */
export function validatePuzzle(data, puzzle) {
  const keys = puzzle.groups.map((g) => g.key);
  const idx = buildIndex(data, puzzle.sport, 0);
  const all = puzzle.groups.flatMap((g) => g.ids);
  if (new Set(all).size !== GROUPS * GROUP_SIZE) return 'names are not 16 distinct players';
  for (const id of all) {
    if (matchCount(idx.keysOf, id, keys) !== 1) return `${id} matches ${matchCount(idx.keysOf, id, keys)} groups`;
  }
  return null;
}
