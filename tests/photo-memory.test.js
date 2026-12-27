// Unit tests for "Photo memory" logic: rounds, order check, clock resume, saved state, share text. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mulberry32 } from '../src/engine/seed.js';
import {
  ROUND_SIZES, MAX_ROUND, MEMORISE_MS, RECALL_MS, WIN_ROUNDS, MIN_POOL,
  makeRun, checkOrder, isWon, isPerfect, resumePhase, sanitizeSaved, shareText,
} from '../src/games/photo-memory/logic.js';

const photos = JSON.parse(readFileSync(new URL('./fixtures/photos/index.json', import.meta.url), 'utf8'));

test('the constants are the contract: 20 rounds, 60 s and 90 s, win at 5', () => {
  assert.deepEqual(ROUND_SIZES, [6, 7, 8, 10, 11, 12, 13, 15, 16, 17, 18, 20, 21, 22, 23, 25, 26, 27, 28, 30]);
  assert.equal(MAX_ROUND, 20);
  assert.equal(ROUND_SIZES.length, MAX_ROUND);
  assert.equal(MEMORISE_MS, 60000);
  assert.equal(RECALL_MS, 90000);
  assert.equal(WIN_ROUNDS, 5);
  assert.equal(MIN_POOL, 58);
});

test('makeRun: 20 rounds with the right sizes', () => {
  const run = makeRun(photos, mulberry32(1));
  assert.equal(run.length, 20);
  run.forEach((round, i) => {
    assert.equal(round.size, ROUND_SIZES[i]);
    assert.equal(round.order.length, ROUND_SIZES[i]);
    assert.equal(round.shuffled.length, ROUND_SIZES[i]);
  });
});

test('makeRun: same seed gives the same run, another seed another run', () => {
  const a = makeRun(photos, mulberry32(42));
  const b = makeRun(photos, mulberry32(42));
  const c = makeRun(photos, mulberry32(43));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('makeRun: no photo twice in a round, none shared with the previous round', () => {
  for (const seed of [1, 2, 3, 99]) {
    const run = makeRun(photos, mulberry32(seed));
    run.forEach((round, i) => {
      assert.equal(new Set(round.order).size, round.order.length, `round ${i + 1} repeats a photo`);
      if (i > 0) {
        const prev = new Set(run[i - 1].order);
        assert.ok(round.order.every((id) => !prev.has(id)), `round ${i + 1} shares a photo with round ${i}`);
      }
    });
  }
});

test('makeRun: shuffled is a permutation of order and never equal to it', () => {
  for (const seed of [5, 6, 7]) {
    for (const round of makeRun(photos, mulberry32(seed))) {
      assert.notDeepEqual(round.shuffled, round.order);
      assert.deepEqual([...round.shuffled].sort(), [...round.order].sort());
    }
  }
});

test('makeRun: categories are mixed (every round uses all five categories, and no category dominates)', () => {
  const cat = new Map(photos.map((p) => [p.id, p.cat]));
  for (const round of makeRun(photos, mulberry32(11))) {
    const counts = new Map();
    for (const id of round.order) counts.set(cat.get(id), (counts.get(cat.get(id)) ?? 0) + 1);
    assert.equal(counts.size, 5, `round of ${round.size} misses a category`);
    const values = [...counts.values()];
    assert.ok(Math.max(...values) - Math.min(...values) <= 2, `unbalanced: ${values.join(',')}`);
  }
});

test('makeRun: a pool smaller than 58 photos is a clear error', () => {
  assert.throws(() => makeRun(photos.slice(0, 57), mulberry32(1)), /at least 58 photos/);
  assert.doesNotThrow(() => makeRun(photos.slice(0, 58), mulberry32(1)));
});

test('checkOrder: perfect, wrong order, nulls and partial placements', () => {
  const order = ['a', 'b', 'c', 'd'];
  assert.deepEqual(checkOrder(order, ['a', 'b', 'c', 'd']), { correct: 4, perfect: true, marks: [true, true, true, true] });
  assert.deepEqual(checkOrder(order, ['a', 'c', 'b', 'd']), { correct: 2, perfect: false, marks: [true, false, false, true] });
  assert.deepEqual(checkOrder(order, ['a', null, 'c', 'd']), { correct: 3, perfect: false, marks: [true, false, true, true] });
  assert.deepEqual(checkOrder(order, [null, null, null, null]), { correct: 0, perfect: false, marks: [false, false, false, false] });
  assert.equal(checkOrder(order, ['a', 'b', 'c']).perfect, false, 'a short placement is not complete');
});

test('isWon and isPerfect', () => {
  assert.equal(isWon(4), false);
  assert.equal(isWon(5), true);
  assert.equal(isWon(20), true);
  assert.equal(isPerfect(19), false);
  assert.equal(isPerfect(20), true);
});

test('resumePhase: every branch', () => {
  const now = 1_000_000;
  // memorise still running: unchanged
  assert.deepEqual(resumePhase({ phase: 'memorise', deadline: now + 5000 }, now), { phase: 'memorise', deadline: now + 5000 });
  // memorise expired: recall with the memorise deadline + 90 s
  assert.deepEqual(resumePhase({ phase: 'memorise', deadline: now - 1000 }, now), { phase: 'recall', deadline: now - 1000 + RECALL_MS });
  // memorise expired more than the recall window ago: timeout
  assert.deepEqual(resumePhase({ phase: 'memorise', deadline: now - RECALL_MS - 1 }, now), { phase: 'timeout' });
  // recall running: unchanged
  assert.deepEqual(resumePhase({ phase: 'recall', deadline: now + 1 }, now), { phase: 'recall', deadline: now + 1 });
  // recall expired: timeout
  assert.deepEqual(resumePhase({ phase: 'recall', deadline: now - 1 }, now), { phase: 'timeout' });
  // exactly at the deadline counts as expired
  assert.deepEqual(resumePhase({ phase: 'recall', deadline: now }, now), { phase: 'timeout' });
  assert.deepEqual(resumePhase({ phase: 'memorise', deadline: now }, now), { phase: 'recall', deadline: now + RECALL_MS });
});

test('sanitizeSaved: garbage gives null, never a throw', () => {
  const run = makeRun(photos, mulberry32(3));
  const junk = [null, undefined, 0, 'x', [], [1, 2], {}, { cleared: 'a', over: false, active: null },
    { cleared: -1, over: false, active: null }, { cleared: 21, over: false, active: null },
    { cleared: 1.5, over: false, active: null }, { cleared: 1, over: 'no', active: null },
    { cleared: 0, over: false, active: 'memorise' }, { cleared: 0, over: false, active: { phase: 'x', deadline: 1 } },
    { cleared: 0, over: false, active: { phase: 'recall', deadline: 'soon', placed: [] } },
    { cleared: 0, over: false, active: { phase: 'recall', deadline: 1, placed: 'nope' } },
    { cleared: 0, over: false, active: { phase: 'recall', deadline: 1, placed: [null] } },
    { cleared: 20, over: false, active: null }, { cleared: 3, over: true, active: { phase: 'recall', deadline: 1, placed: [] } }];
  for (const saved of junk) assert.equal(sanitizeSaved(saved, run), null, JSON.stringify(saved));
  assert.equal(sanitizeSaved({ cleared: 0, over: false, active: null }, null), null);
});

test('sanitizeSaved: a photo that is not in the round is rejected, a duplicate too', () => {
  const run = makeRun(photos, mulberry32(3));
  const round = run[0];
  const outside = photos.find((p) => !round.order.includes(p.id)).id;
  const placed = round.order.map(() => null);
  placed[0] = outside;
  assert.equal(sanitizeSaved({ cleared: 0, over: false, active: { phase: 'recall', deadline: 1, placed } }, run), null);
  placed[0] = round.order[0];
  placed[1] = round.order[0];
  assert.equal(sanitizeSaved({ cleared: 0, over: false, active: { phase: 'recall', deadline: 1, placed } }, run), null);
});

test('sanitizeSaved: valid states come back clean', () => {
  const run = makeRun(photos, mulberry32(3));
  const round = run[2];
  assert.deepEqual(sanitizeSaved({ cleared: 2, over: false, active: null }, run), { cleared: 2, over: false, active: null });
  assert.deepEqual(sanitizeSaved({ cleared: 7, over: true, active: null }, run), { cleared: 7, over: true, active: null });
  const placed = round.order.map((id, i) => (i % 2 ? null : id));
  assert.deepEqual(
    sanitizeSaved({ cleared: 2, over: false, active: { phase: 'recall', deadline: 5000, placed } }, run),
    { cleared: 2, over: false, active: { phase: 'recall', deadline: 5000, placed } });
  // a memorise state has nothing placed: whatever is saved there is dropped
  assert.deepEqual(
    sanitizeSaved({ cleared: 2, over: false, active: { phase: 'memorise', deadline: 5000, placed: [1] } }, run),
    { cleared: 2, over: false, active: { phase: 'memorise', deadline: 5000, placed: round.order.map(() => null) } });
});

test('shareText: header, rows of ten, no spoilers', () => {
  const text = shareText({ puzzleNo: 12, cleared: 7 });
  assert.equal(text, 'Daily Games · Photo memory #12 7/20\n🟩🟩🟩🟩🟩🟩🟩🟥⬛⬛\n⬛⬛⬛⬛⬛⬛⬛⬛⬛⬛');
  assert.equal(shareText({ puzzleNo: 1, cleared: 0 }).split('\n')[1], '🟥⬛⬛⬛⬛⬛⬛⬛⬛⬛');
  const perfect = shareText({ puzzleNo: 3, cleared: 20 });
  assert.equal(perfect, 'Daily Games · Photo memory #3 20/20\n🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩\n🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩');
  assert.ok(!/[A-Za-z]/.test(text.split('\n').slice(1).join('')), 'the rows hold no words');
});
