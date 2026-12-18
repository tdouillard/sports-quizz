// Unit tests for "Which one?": question builders (pure) and scoring. Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../src/engine/seed.js';
import { buildRounds, makeOptions, topKey, seasons, TYPES, ROUNDS, FOOTBALL_LEAGUES } from '../src/games/league-pick/questions.js';
import { pointsFor, scoreOf, shareText, isWon, PASS_MARK, TIME_LIMIT_MS } from '../src/games/league-pick/logic.js';
import { synthetic } from './fixtures/league-pick/synthetic.js';

const SPORTS = ['football', 'nba', 'lol', 'olympics'];
const data = Object.fromEntries(SPORTS.map((s) => [s, synthetic(s, { seed: 11, count: 60 })]));
const rounds = (sport, seed = 42) => buildRounds(data[sport], mulberry32(seed), { sport, mode: 'daily' });

test('same seed gives the same rounds (daily puzzles are shared)', () => {
  for (const sport of SPORTS) {
    const a = JSON.stringify(rounds(sport, 42));
    const b = JSON.stringify(rounds(sport, 42));
    assert.equal(a, b, sport);
  }
});

test('different seeds give different rounds', () => {
  for (const sport of SPORTS) assert.notEqual(JSON.stringify(rounds(sport, 1)), JSON.stringify(rounds(sport, 2)), sport);
});

test('each sport builds the full 10 rounds from synthetic data', () => {
  for (const sport of SPORTS) {
    for (const seed of [1, 2, 3]) assert.equal(rounds(sport, seed).length, ROUNDS, `${sport} seed ${seed}`);
  }
});

test('every question has 2–4 distinct options and exactly one correct answer', () => {
  for (const sport of SPORTS) {
    for (let seed = 1; seed <= 25; seed++) {
      for (const q of rounds(sport, seed)) {
        const where = `${sport} ${q.type} seed ${seed}`;
        assert.ok(q.options.length >= 2 && q.options.length <= 4, `${where}: ${q.options.length} options`);
        const values = q.options.map((o) => o.value);
        assert.equal(new Set(values).size, values.length, `${where}: duplicate values`);
        assert.equal(values.filter((v) => v === q.answer).length, 1, `${where}: correct count`);
        assert.ok(q.prompt.startsWith('league-pick.q.'), where);
        assert.ok(TYPES[sport].includes(q.type), `${where}: type not allowed for ${sport}`);
      }
    }
  }
});

test('option labels are distinct (no two cards read the same)', () => {
  for (const sport of SPORTS) {
    for (let seed = 1; seed <= 10; seed++) {
      for (const q of rounds(sport, seed)) {
        const labels = q.options.map((o) => o.flag ?? o.i18n ?? o.text ?? o.value);
        const texts = q.options.map((o) => (o.flag ? `flag:${o.flag}` : o.i18n ? `${o.i18n}${o.value}` : `t:${o.text ?? o.value}`));
        assert.equal(new Set(texts).size, texts.length, `${sport} ${q.type}: ${labels.join(',')}`);
      }
    }
  }
});

test('the subject never reveals the answer (no nationality or country on player subjects)', () => {
  for (const sport of SPORTS) {
    for (let seed = 1; seed <= 20; seed++) {
      for (const q of rounds(sport, seed)) {
        if (q.subject.kind === 'player') {
          assert.equal(q.subject.nationality, undefined, `${sport} ${q.type}`);
          assert.equal(q.subject.stints, undefined);
        }
        if (q.type === 'club-country') assert.equal(q.subject.country, undefined, 'club-country must not show the country');
        if (q.type === 'team-conf') assert.equal(q.subject.group, undefined);
      }
    }
  }
});

test('each sport covers its question types across seeds', () => {
  for (const sport of SPORTS) {
    const seen = new Set();
    for (let seed = 1; seed <= 30; seed++) for (const q of rounds(sport, seed)) seen.add(q.type);
    for (const type of TYPES[sport]) assert.ok(seen.has(type), `${sport} never produced ${type}`);
  }
});

test('city-year questions only use cities that hosted once, and the answer is that edition', () => {
  const { editions } = data.olympics;
  for (let seed = 1; seed <= 40; seed++) {
    for (const q of rounds('olympics', seed).filter((x) => x.type === 'city-year')) {
      const city = q.subject.city;
      assert.equal(editions.filter((e) => e.city === city).length, 1, city);
      assert.equal(q.answer, q.subject.id);
      assert.equal(q.vars.city, city);
    }
  }
});

test('edition-city: the subject is the Games (no city shown), the answer is its host city', () => {
  const byId = new Map(data.olympics.editions.map((e) => [e.id, e]));
  for (let seed = 1; seed <= 40; seed++) {
    for (const q of rounds('olympics', seed).filter((x) => x.type === 'edition-city')) {
      assert.equal(q.subject.city, undefined, 'the host city must not be shown');
      assert.equal(q.answer, byId.get(q.subject.id).city);
      assert.equal(q.options.filter((o) => o.text === q.answer).length, 1);
    }
  }
});

test('topKey: the sport-specific key with the most seasons, null on a tie', () => {
  const now = 2026;
  const p = { stints: [
    { teamId: 'a', from: 2000, to: 2002 }, // 3
    { teamId: 'b', from: 2003, to: 2005 }, // 3
    { teamId: 'a', from: 2010, to: 2012 }, // +3 → a = 6
  ] };
  assert.equal(topKey(p, now, (s) => s.teamId), 'a');
  assert.equal(topKey({ stints: [{ teamId: 'a', from: 2000, to: 2002 }, { teamId: 'b', from: 2003, to: 2005 }] }, now, (s) => s.teamId), null);
  assert.equal(topKey({ stints: [{ teamId: 'a', from: 2020, to: null }] }, now, (s) => s.teamId), 'a');
  assert.equal(topKey({ stints: [{ teamId: 'x', from: 2000, to: 2001 }] }, now, () => null), null);
  assert.equal(seasons({ from: 2020, to: null }, 2026), 7);
});

test('football player-league answer is the league of the most seasons', () => {
  const leagueOf = { 'fb-a': 'eng', 'fb-b': 'esp', 'fb-c': 'other' };
  const p = { stints: [{ teamId: 'fb-a', from: 2000, to: 2004 }, { teamId: 'fb-b', from: 2005, to: 2006 }, { teamId: 'fb-c', from: 2007, to: 2020 }] };
  const key = (s) => (FOOTBALL_LEAGUES[leagueOf[s.teamId]] ? leagueOf[s.teamId] : null);
  assert.equal(topKey(p, 2026, key), 'eng'); // "other" seasons do not count
});

test('makeOptions: correct + distractors, never the correct value again, null when too few', () => {
  const rng = mulberry32(5);
  const correct = { value: 'x', text: 'X' };
  const all = [{ value: 'a', text: 'A' }, { value: 'b', text: 'B' }, { value: 'x', text: 'X2' }, { value: 'c', text: 'C' }];
  const opts = makeOptions(rng, correct, all, 3);
  assert.equal(opts.length, 4);
  assert.equal(opts.filter((o) => o.value === 'x').length, 1);
  assert.equal(makeOptions(rng, correct, all.slice(0, 2), 3), null);
  assert.equal(makeOptions(rng, correct, [...all, { value: 'a', text: 'A' }], 3).length, 4, 'duplicates are dropped');
  // a candidate reading the same as the answer is dropped: only b and c are left, so 3 distractors are impossible
  assert.equal(makeOptions(rng, correct, [{ value: 'a', text: 'X' }, { value: 'b', text: 'B' }, { value: 'c', text: 'C' }], 3), null);
  assert.equal(makeOptions(rng, correct, [{ value: 'a', text: 'X' }, { value: 'b', text: 'B' }, { value: 'c', text: 'C' }, { value: 'd', text: 'D' }], 3).length, 4);
});

test('empty or unusable data gives no rounds instead of throwing', () => {
  assert.deepEqual(buildRounds({ teams: [], players: [] }, mulberry32(1), { sport: 'nba' }), []);
  assert.deepEqual(buildRounds({ teams: [], players: [] }, mulberry32(1), { sport: 'unknown' }), []);
});

test('points: 100 × (1 + remaining/12 s) when correct, 0 otherwise', () => {
  assert.equal(pointsFor(true, TIME_LIMIT_MS), 200);
  assert.equal(pointsFor(true, 0), 100);
  assert.equal(pointsFor(true, 6000), 150);
  assert.equal(pointsFor(true, TIME_LIMIT_MS * 3), 200, 'bonus is capped');
  assert.equal(pointsFor(false, TIME_LIMIT_MS), 0);
});

test('scoreOf and shareText: counts, points and the 🟩🟥 line', () => {
  const answers = [
    { value: 'a', ok: true, left: 12000 }, // 200
    { value: null, ok: false, left: 0 }, // 0 (timeout)
    { value: 'b', ok: true, left: 6000 }, // 150
  ];
  assert.deepEqual(scoreOf(answers), { correct: 2, points: 350 });
  assert.equal(shareText({ sport: 'NBA', puzzleNo: 12, answers }), 'Daily Games · Which one? NBA #12 2/3 · 350 pts\n🟩🟥🟩');
});

test('won from 7 correct answers', () => {
  assert.equal(PASS_MARK, 7);
  assert.equal(isWon(6), false);
  assert.equal(isWon(7), true);
});
