// Unit tests for "Higher or lower": metric extraction (pure), the run chain and the answer check. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../src/engine/seed.js';
import { METRICS, metricsFor, metricValue, honourCount, statOf, birthYear, MIN_POOL, TROPHY_KINDS } from '../src/games/higher-lower/metrics.js';
import { createRun, buildPool, makeChain, isCorrect, isWon, isPerfect, shareText, DAILY_LENGTH, WIN_STREAK, EQUAL_CAP } from '../src/games/higher-lower/logic.js';
import { synthetic } from './fixtures/league-pick/synthetic.js';

const SPORTS = ['nba', 'football', 'lol', 'olympics'];
const ctx = (over = {}) => ({ refYear: 2026, editions: [], ...over });
const metric = (id) => METRICS.find((m) => m.id === id);

/* ---------- metric extraction on explicit players ---------- */

test('honourCount counts the kinds asked for, null without an honours list', () => {
  const p = { honours: [{ kind: 'champion' }, { kind: 'mvp' }, { kind: 'champion' }] };
  assert.equal(honourCount(p, ['champion']), 2);
  assert.equal(honourCount(p, ['mvp', 'all-star']), 1);
  assert.equal(honourCount({}, ['champion']), null);
  assert.equal(honourCount({ honours: [] }, ['champion']), 0, 'no honours is a real 0');
});

test('statOf and heightCm: missing values are null, not 0', () => {
  assert.equal(statOf({ stats: { pts: 1200 } }, 'pts'), 1200);
  assert.equal(statOf({ stats: {} }, 'pts'), null);
  assert.equal(statOf({}, 'pts'), null);
  assert.equal(metricValue(metric('nba-height'), { heightCm: 206 }, ctx()), 206);
  assert.equal(metricValue(metric('nba-height'), {}, ctx()), null);
});

test('birthYear reads "1984-12-30" and "1984", null when unknown', () => {
  assert.equal(birthYear({ born: '1984-12-30' }), 1984);
  assert.equal(birthYear({ born: '1984' }), 1984);
  assert.equal(birthYear({ born: null }), null);
  assert.equal(birthYear({}), null);
});

test('NBA titles, MVPs, all-stars read from honours', () => {
  const p = { honours: [{ kind: 'champion', year: 2012 }, { kind: 'champion', year: 2013 }, { kind: 'mvp' }, { kind: 'all-star' }, { kind: 'all-star' }, { kind: 'all-star' }] };
  assert.equal(metricValue(metric('nba-titles'), p, ctx()), 2);
  assert.equal(metricValue(metric('nba-mvp'), p, ctx()), 1);
  assert.equal(metricValue(metric('nba-allstar'), p, ctx()), 3);
});

test('football: trophies count only trophy kinds (not Ballon d’Or or top scorer)', () => {
  const p = { honours: [{ kind: 'ballon-dor' }, { kind: 'golden-boot' }, { kind: 'league-title' }, { kind: 'ucl' }, { kind: 'cup' }] };
  assert.deepEqual(TROPHY_KINDS.includes('ballon-dor'), false);
  assert.equal(metricValue(metric('fb-trophies'), p, ctx()), 3);
  assert.equal(metricValue(metric('fb-ballon'), p, ctx()), 1);
});

test('football: clubs = distinct teams in the career', () => {
  const p = { stints: [{ teamId: 'a', from: 2000, to: 2002 }, { teamId: 'b', from: 2003, to: 2004 }, { teamId: 'a', from: 2010, to: 2011 }] };
  assert.equal(metricValue(metric('fb-clubs'), p, ctx()), 2);
  assert.equal(metricValue(metric('fb-clubs'), {}, ctx()), null);
});

test('age: refYear minus birth year (older = higher); missing birth → null', () => {
  assert.equal(metricValue(metric('fb-age'), { born: '1990-01-01' }, ctx({ refYear: 2026 })), 36);
  assert.equal(metricValue(metric('oly-age'), { born: '1990' }, ctx({ refYear: 2030 })), 40);
  assert.equal(metricValue(metric('fb-age'), {}, ctx()), null);
});

test('LoL: years active from the first to the last stint (open careers run to refYear)', () => {
  const p = { stints: [{ teamId: 'a', from: 2014, to: 2017 }, { teamId: 'b', from: 2018, to: null }] };
  assert.equal(metricValue(metric('lol-years'), p, ctx({ refYear: 2026 })), 12);
  assert.equal(metricValue(metric('lol-years'), { stints: [] }, ctx()), null);
});

test('Olympics: medals from honours (fallback to stats.medals), golds, Games attended', () => {
  const p = { honours: [{ kind: 'gold', edition: '2008-summer' }, { kind: 'silver' }, { kind: 'bronze' }], stats: { medals: 9 }, extra: { season: 'summer' } };
  assert.equal(metricValue(metric('oly-medals'), p, ctx()), 3);
  assert.equal(metricValue(metric('oly-medals'), { stats: { medals: 9 } }, ctx()), 9);
  assert.equal(metricValue(metric('oly-golds'), p, ctx()), 1);

  const editions = [
    { id: '2008-summer', year: 2008, season: 'summer' },
    { id: '2010-winter', year: 2010, season: 'winter' },
    { id: '2012-summer', year: 2012, season: 'summer' },
  ];
  const athlete = { stints: [{ teamId: 'us', from: 2008, to: 2012 }], extra: { season: 'summer' } };
  assert.equal(metricValue(metric('oly-editions'), athlete, ctx({ editions })), 2, 'summer-only athlete skips the winter Games');
  assert.equal(metricValue(metric('oly-editions'), athlete, ctx()), null, 'no editions list → unknown');
});

test('every metric has an i18n title and unit key and belongs to one sport', () => {
  const sports = new Set(['nba', 'football', 'lol', 'olympics']);
  for (const m of METRICS) {
    assert.ok(sports.has(m.sport), m.id);
    assert.ok(m.title.startsWith('higher-lower.m.'), m.id);
    assert.ok(m.unit.startsWith('higher-lower.u.'), m.id);
  }
  for (const s of sports) assert.ok(metricsFor(s).length >= 4, s);
});

/* ---------- pools, runs and the chain ---------- */

test('daily pools prefer fame ≥ 50 when there are enough players', () => {
  const players = [
    ...Array.from({ length: 30 }, (_, i) => ({ id: `hi${i}`, name: `H${i}`, fame: 60, honours: [{ kind: 'champion' }] })),
    ...Array.from({ length: 30 }, (_, i) => ({ id: `lo${i}`, name: `L${i}`, fame: 20, honours: [{ kind: 'champion' }] })),
  ];
  const pool = buildPool(players, metric('nba-titles'), ctx(), 'daily');
  assert.equal(pool.length, 30);
  assert.ok(pool.every((e) => e.id.startsWith('hi')));
});

test('a metric the data does not have is never chosen', () => {
  const nba = synthetic('nba', { seed: 3, count: 60 });
  const noPoints = nba.players.map((p) => ({ ...p, stats: {} }));
  for (let seed = 1; seed <= 20; seed++) {
    const run = createRun({ players: noPoints, sport: 'nba', rng: mulberry32(seed), refYear: 2026 });
    assert.notEqual(run.metric.id, 'nba-points');
  }
});

test('createRun: same seed gives the same metric and the same chain (daily is shared)', () => {
  for (const sport of SPORTS) {
    const { players, editions } = synthetic(sport, { seed: 9, count: 60 });
    const trace = (seed) => {
      const run = createRun({ players, sport, mode: 'daily', rng: mulberry32(seed), refYear: 2026, editions });
      return [run.metric.id, ...Array.from({ length: DAILY_LENGTH + 1 }, () => run.next().id)].join('|');
    };
    assert.equal(trace(77), trace(77), sport);
  }
});

test('createRun returns null when no metric has enough players', () => {
  assert.equal(createRun({ players: [{ id: 'x', name: 'X', fame: 90 }], sport: 'nba', rng: mulberry32(1), refYear: 2026 }), null);
});

test('chain: never the same player twice in a row, and identical values stay under the 20 % cap', () => {
  const pool = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, nationality: null, value: i % 4 === 0 ? 0 : i }));
  const next = makeChain(pool, mulberry32(4)).next;
  let prev = null;
  let pairs = 0;
  let equal = 0;
  for (let i = 0; i < 300; i++) {
    const cur = next();
    if (prev) {
      assert.notEqual(cur.id, prev.id, 'same player twice in a row');
      pairs++;
      if (cur.value === prev.value) equal++;
      assert.ok(equal <= EQUAL_CAP * pairs + 1e-9, `equal ${equal} of ${pairs}`);
    }
    prev = cur;
  }
});

test('chain only uses players from the pool', () => {
  const pool = [{ id: 'a', value: 1 }, { id: 'b', value: 2 }, { id: 'c', value: 3 }];
  const next = makeChain(pool, mulberry32(2)).next;
  for (let i = 0; i < 50; i++) assert.ok(['a', 'b', 'c'].includes(next().id));
});

/* ---------- answers, streaks, share ---------- */

test('isCorrect: higher / lower, equal values are right for both', () => {
  const l = { value: 5 };
  assert.equal(isCorrect('higher', l, { value: 6 }), true);
  assert.equal(isCorrect('higher', l, { value: 4 }), false);
  assert.equal(isCorrect('lower', l, { value: 4 }), true);
  assert.equal(isCorrect('lower', l, { value: 6 }), false);
  assert.equal(isCorrect('higher', l, { value: 5 }), true);
  assert.equal(isCorrect('lower', l, { value: 5 }), true);
});

test('streaks: won from 10, a daily run is perfect at 30 only', () => {
  assert.equal(isWon(WIN_STREAK - 1), false);
  assert.equal(isWon(WIN_STREAK), true);
  assert.equal(isPerfect(DAILY_LENGTH, 'daily'), true);
  assert.equal(isPerfect(DAILY_LENGTH - 1, 'daily'), false);
  assert.equal(isPerfect(DAILY_LENGTH, 'practice'), false, 'practice is endless');
});

test('shareText: sport, puzzle number and streak', () => {
  assert.equal(shareText({ sport: 'NBA', puzzleNo: 14, streak: 14 }), 'Daily Games · Higher or lower NBA #14 · streak 14 🔥');
});

test('a small pool still plays a full daily run (players repeat only after the pool is nearly used up)', () => {
  const players = Array.from({ length: MIN_POOL }, (_, i) => ({ id: `s${i}`, name: `S${i}`, fame: 80, honours: Array.from({ length: i % 4 }, () => ({ kind: 'champion' })) }));
  const run = createRun({ players, sport: 'nba', rng: mulberry32(3), refYear: 2026 });
  assert.ok(run, 'run created');
  const ids = Array.from({ length: DAILY_LENGTH + 1 }, () => run.next().id);
  assert.equal(new Set(ids.slice(0, MIN_POOL - 1)).size, MIN_POOL - 1, 'no repeats within the first pool cycle');
  for (let i = 1; i < ids.length; i++) assert.notEqual(ids[i], ids[i - 1]);
});
