/* "Photo memory" logic: the 20 rounds (sizes, photo choice), order check, clock resume, saved-state checks and share text.
   Pure (no DOM, no fetch), importable from Node tests. Only the rng gives randomness, so the daily run is the same for everyone. */

import { shuffle } from '../../engine/seed.js';

export const ROUND_SIZES = [6, 7, 8, 10, 11, 12, 13, 15, 16, 17, 18, 20, 21, 22, 23, 25, 26, 27, 28, 30];
export const MAX_ROUND = 20;
export const MEMORISE_MS = 60000;
export const RECALL_MS = 90000;
export const WIN_ROUNDS = 5;
/* Two neighbouring rounds share no photo: the pool must hold the biggest pair of neighbours (28 + 30). */
export const MIN_POOL = Math.max(...ROUND_SIZES.slice(1).map((n, i) => n + ROUND_SIZES[i]));

/**
 * The 20 rounds of a run, from the photos (entries { id, cat, … }) and the rng.
 * Each round: { size, order: [photoId…] (the right order), shuffled: [photoId…] (the tray, never equal to order) }.
 * No photo twice in a round, none shared with the previous round. Each round takes its photos round-robin over the
 * categories (the least used first), so the categories are mixed as evenly as the pool allows.
 */
export function makeRun(photos, rng) {
  const pool = [...new Map((photos ?? []).map((p) => [p.id, p])).values()];
  if (pool.length < MIN_POOL) {
    throw new Error(`photo-memory: need at least ${MIN_POOL} photos (two neighbouring rounds), got ${pool.length}`);
  }
  const uses = new Map(pool.map((p) => [p.id, 0]));
  const rounds = [];
  let previous = new Set();
  for (const size of ROUND_SIZES) {
    // shuffled first, then stable-sorted by use: the rng decides among equally used photos
    const candidates = shuffle(rng, pool.filter((p) => !previous.has(p.id)))
      .sort((a, b) => uses.get(a.id) - uses.get(b.id));
    const byCat = new Map();
    for (const p of candidates) {
      if (!byCat.has(p.cat)) byCat.set(p.cat, []);
      byCat.get(p.cat).push(p);
    }
    const taken = new Map(); // category → picks in this round
    const chosen = [];
    while (chosen.length < size) {
      // the categories that still have photos and the fewest picks this round; ties go to the rng
      let tied = [];
      let fewest = Infinity;
      for (const [cat, list] of byCat) {
        if (!list.length) continue;
        const n = taken.get(cat) ?? 0;
        if (n < fewest) { fewest = n; tied = [cat]; } else if (n === fewest) tied.push(cat);
      }
      if (!tied.length) throw new Error('photo-memory: pool exhausted'); // cannot happen: the pool check above
      const cat = tied[Math.floor(rng() * tied.length)];
      chosen.push(byCat.get(cat).shift());
      taken.set(cat, (taken.get(cat) ?? 0) + 1);
    }
    const order = shuffle(rng, chosen.map((p) => p.id));
    let shuffled = shuffle(rng, order);
    if (shuffled.every((id, i) => id === order[i])) shuffled = [...order.slice(1), order[0]];
    for (const id of order) uses.set(id, uses.get(id) + 1);
    rounds.push({ size, order, shuffled });
    previous = new Set(order);
  }
  return rounds;
}

/**
 * Compares the placed photos with the right order. placed[i] is the photo id in slot i, or null when empty.
 * marks[i] is true when slot i is right. perfect: every slot right.
 */
export function checkOrder(order, placed = []) {
  const marks = order.map((id, i) => placed[i] != null && placed[i] === id);
  const correct = marks.filter(Boolean).length;
  return { correct, perfect: order.length > 0 && correct === order.length, marks };
}

export const isWon = (cleared) => cleared >= WIN_ROUNDS;
export const isPerfect = (cleared) => cleared >= MAX_ROUND;

/**
 * The phase that applies at `now` for a saved clock { phase: 'memorise'|'recall', deadline } (epoch ms).
 * An expired memorise goes on to recall with deadline = memorise deadline + RECALL_MS (or times out if that has
 * passed too); an expired recall is { phase: 'timeout' }. Returns { phase, deadline } or { phase: 'timeout' }.
 */
export function resumePhase(saved, now) {
  if (saved.phase === 'memorise') {
    if (now < saved.deadline) return { phase: 'memorise', deadline: saved.deadline };
    return resumePhase({ phase: 'recall', deadline: saved.deadline + RECALL_MS }, now);
  }
  if (saved.phase === 'recall' && now < saved.deadline) return { phase: 'recall', deadline: saved.deadline };
  return { phase: 'timeout' };
}

const isId = (value) => typeof value === 'string' && value.length > 0;

/**
 * Checks a saved daily state against the run (the rounds from makeRun). Returns a clean state
 * { cleared, over, active: null | { phase, deadline, placed } } or null when it is corrupt or does not match the run.
 */
export function sanitizeSaved(saved, run) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null;
  if (!Array.isArray(run) || !run.length) return null;
  const { cleared, over, active } = saved;
  if (!Number.isInteger(cleared) || cleared < 0 || cleared > run.length) return null;
  if (typeof over !== 'boolean') return null;

  if (over) return active == null ? { cleared, over: true, active: null } : null;
  if (cleared >= run.length) return null; // a finished run is saved as over
  if (active == null) return { cleared, over: false, active: null };
  if (typeof active !== 'object' || Array.isArray(active)) return null;
  if (active.phase !== 'memorise' && active.phase !== 'recall') return null;
  if (typeof active.deadline !== 'number' || !Number.isFinite(active.deadline)) return null;

  const round = run[cleared];
  if (!round || !round.order) return null;
  if (active.phase === 'memorise') {
    return { cleared, over: false, active: { phase: 'memorise', deadline: active.deadline, placed: round.order.map(() => null) } };
  }
  const placed = active.placed;
  if (!Array.isArray(placed) || placed.length !== round.size) return null;
  const allowed = new Set(round.order);
  const seen = new Set();
  for (const id of placed) {
    if (id === null) continue;
    if (!isId(id) || !allowed.has(id) || seen.has(id)) return null;
    seen.add(id);
  }
  return { cleared, over: false, active: { phase: 'recall', deadline: active.deadline, placed: placed.slice() } };
}

/** Share text: a header and one row of 10 squares per 10 rounds. 🟩 cleared, 🟥 the failed one, ⬛ the rest. No spoilers. */
export function shareText({ puzzleNo, cleared }) {
  const squares = [];
  for (let i = 0; i < MAX_ROUND; i++) {
    if (i < cleared) squares.push('🟩');
    else if (i === cleared && cleared < MAX_ROUND) squares.push('🟥');
    else squares.push('⬛');
  }
  const rows = [];
  for (let i = 0; i < squares.length; i += 10) rows.push(squares.slice(i, i + 10).join(''));
  return [`Daily Games · Photo memory #${puzzleNo} ${cleared}/${MAX_ROUND}`, ...rows].join('\n');
}
