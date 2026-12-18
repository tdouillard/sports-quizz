// Unit tests for the Connections logic (generation, checking, share text). Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mulberry32, hashString } from '../src/engine/seed.js';
import {
  makePuzzle, initState, submitGuess, buildResult, shareText, validatePuzzle, buildIndex,
  groupIndexOf, isOver, MAX_MISTAKES, LEVEL_EMOJI,
} from '../src/games/connections/logic.js';
import { attributesOf, keyOf } from '../src/games/connections/categories.js';

const load = (rel) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'));
const rich = { sport: 'nba', players: load('./fixtures/connections/players.json'), teams: load('./fixtures/connections/teams.json') };
const rng = (seed) => mulberry32(hashString(String(seed)));

test('same seed gives the same puzzle, another seed gives another one', () => {
  const a = makePuzzle(rich, rng('2026-12-18:connections:nba'));
  const b = makePuzzle(rich, rng('2026-12-18:connections:nba'));
  assert.ok(a, 'a puzzle is generated from the rich fixture');
  assert.deepEqual(a, b);
  const seen = new Set();
  for (let s = 0; s < 6; s++) seen.add(JSON.stringify(makePuzzle(rich, rng(`seed-${s}`)).groups.map((g) => g.key)));
  assert.ok(seen.size > 1, 'different seeds vary the categories');
});

test('every name matches exactly one of the four chosen categories (30 seeds)', () => {
  for (let s = 0; s < 30; s++) {
    const p = makePuzzle(rich, rng(`fair-${s}`));
    assert.ok(p, `seed ${s} produced a puzzle`);
    assert.equal(validatePuzzle(rich, p), null, `seed ${s}`);
    // independent check, straight from the attributes
    const byId = new Map(rich.players.map((x) => [x.id, x]));
    const keys = p.groups.map((g) => g.key);
    for (const id of p.ids) {
      const have = attributesOf('nba', rich, byId.get(id)).map(keyOf);
      assert.equal(keys.filter((k) => have.includes(k)).length, 1, `${id} in seed ${s}`);
    }
  }
});

test('four distinct groups of four distinct names, levels 1..4 in order', () => {
  for (let s = 0; s < 10; s++) {
    const p = makePuzzle(rich, rng(`shape-${s}`));
    assert.equal(p.groups.length, 4);
    assert.deepEqual(p.groups.map((g) => g.level), [1, 2, 3, 4]);
    p.groups.forEach((g) => assert.equal(g.ids.length, 4));
    assert.equal(new Set(p.groups.flatMap((g) => g.ids)).size, 16);
    assert.equal(p.ids.length, 16);
    assert.deepEqual([...p.ids].sort(), p.groups.flatMap((g) => g.ids).sort());
  }
});

test('the rich fixture uses famous names only (fame floor 55 or higher is enough)', () => {
  assert.ok(makePuzzle(rich, rng('famous')).fameFloor >= 55);
});

test('not enough players: no puzzle (the page shows a notice)', () => {
  const few = { sport: 'nba', players: rich.players.slice(0, 10), teams: rich.teams };
  assert.equal(makePuzzle(few, rng('few')), null);
  // the shared fixtures have 15 NBA players and 10 football players: both too few for 16 tiles
  const shared = { sport: 'nba', players: load('./fixtures/nba/players.json'), teams: load('./fixtures/nba/teams.json') };
  assert.equal(makePuzzle(shared, rng('shared')), null);
});

test('indexing: every category has at least one member and no duplicate members', () => {
  const idx = buildIndex(rich, 'nba', 0);
  for (const c of idx.cats.values()) {
    assert.ok(c.members.length >= 1);
    assert.equal(new Set(c.members).size, c.members.length, c.key);
  }
  assert.ok(idx.cats.has('team:nba-lal'));
  assert.ok(idx.cats.has('honour:champion'));
  assert.ok(idx.cats.has('both:nba-cle+nba-mia'), 'pairs of teams give "both" categories');
});

test('sport adapters: football leagues, lol regions and roles, olympics sports and editions', () => {
  const fb = { sport: 'football', teams: [{ id: 'fb-psg', league: 'fra', group: 'fra' }, { id: 'fb-x', league: 'other' }],
    players: [{ id: 'fb-a', nationality: ['fr'], positions: ['FW', 'MF'], stints: [{ teamId: 'fb-psg' }, { teamId: 'fb-x' }], honours: [{ kind: 'ucl' }] }] };
  const fbKeys = attributesOf('football', fb, fb.players[0]).map(keyOf);
  assert.ok(fbKeys.includes('league:fra'));
  assert.ok(fbKeys.includes('pos:FW') && fbKeys.includes('pos:MF'));
  assert.ok(!fbKeys.some((k) => k.includes('other')), 'vague leagues are skipped');

  const lol = { sport: 'lol', teams: [{ id: 'lol-t1', group: 'lck' }], players: [{ id: 'lol-p', positions: ['mid'], stints: [{ teamId: 'lol-t1' }], nationality: ['kr'] }] };
  const lolKeys = attributesOf('lol', lol, lol.players[0]).map(keyOf);
  assert.ok(lolKeys.includes('region:lck') && lolKeys.includes('pos:mid') && lolKeys.includes('team:lol-t1'));

  const oly = { sport: 'olympics', teams: [], players: [{ id: 'oly-a', positions: ['swimming'], nationality: ['us'], born: '1990',
    honours: [{ kind: 'gold', edition: '2008-summer', event: '100 m' }] }] };
  const olyKeys = attributesOf('olympics', oly, oly.players[0]).map(keyOf);
  assert.deepEqual(olyKeys.sort(), ['decade:1990', 'edition:2008-summer', 'honour:gold', 'nat:us', 'sport:swimming'].sort());
});

test('submit: four from one group is correct and solves it', () => {
  const p = makePuzzle(rich, rng('submit'));
  let st = initState(p);
  const r = submitGuess(p, st, p.groups[2].ids);
  assert.equal(r.outcome, 'correct');
  assert.equal(r.group, 2);
  assert.deepEqual(r.state.solved, [2]);
  assert.equal(r.state.mistakes, 0);
  assert.deepEqual(st.solved, [], 'the input state is not mutated');
});

test('submit: three from one group and one elsewhere is "one away" and costs a mistake', () => {
  const p = makePuzzle(rich, rng('oneaway'));
  const ids = [...p.groups[0].ids.slice(0, 3), p.groups[1].ids[0]];
  const r = submitGuess(p, initState(p), ids);
  assert.equal(r.outcome, 'one-away');
  assert.equal(r.state.mistakes, 1);
  assert.deepEqual(r.state.solved, []);
});

test('submit: two and two (or all different) is a plain wrong answer', () => {
  const p = makePuzzle(rich, rng('wrong'));
  const ids = [p.groups[0].ids[0], p.groups[0].ids[1], p.groups[1].ids[0], p.groups[1].ids[1]];
  assert.equal(submitGuess(p, initState(p), ids).outcome, 'wrong');
  const all = [p.groups[0].ids[0], p.groups[1].ids[0], p.groups[2].ids[0], p.groups[3].ids[0]];
  assert.equal(submitGuess(p, initState(p), all).outcome, 'wrong');
});

test('submit: four mistakes lose the game and the state is over; a win solves all four', () => {
  const p = makePuzzle(rich, rng('loss'));
  const bad = [p.groups[0].ids[0], p.groups[0].ids[1], p.groups[1].ids[0], p.groups[1].ids[1]];
  let st = initState(p);
  for (let i = 0; i < MAX_MISTAKES; i++) {
    assert.ok(!isOver(p, st));
    st = submitGuess(p, st, bad).state;
  }
  assert.equal(st.mistakes, MAX_MISTAKES);
  assert.ok(isOver(p, st));
  assert.equal(submitGuess(p, st, p.groups[0].ids).outcome, 'ignored');
  const lost = buildResult(p, st, { puzzleNo: 7 });
  assert.equal(lost.won, false);
  assert.equal(lost.score, 'X');
  assert.equal(lost.numeric, null, 'a loss does not record a best score');

  let won = initState(p);
  won = submitGuess(p, won, p.groups[0].ids).state;
  won = submitGuess(p, won, [...p.groups[1].ids.slice(0, 3), p.groups[0].ids[0]]).state; // one away, mistake 1
  for (const g of [1, 2, 3]) won = submitGuess(p, won, p.groups[g].ids).state;
  assert.ok(isOver(p, won));
  const win = buildResult(p, won, { puzzleNo: 7 });
  assert.equal(win.won, true);
  assert.equal(win.score, '1');
  assert.equal(win.numeric, 1);
  assert.equal(win.higherIsBetter, false);
});

test('share text: header with the sport and puzzle number, one line of four squares per submission', () => {
  const p = makePuzzle(rich, rng('share'));
  const g = groupIndexOf(p);
  assert.equal(g.get(p.groups[3].ids[0]), 3);
  let st = initState(p);
  st = submitGuess(p, st, [p.groups[3].ids[0], p.groups[3].ids[1], p.groups[0].ids[0], p.groups[0].ids[1]]).state;
  st = submitGuess(p, st, p.groups[0].ids).state;
  const text = shareText(p, st, { puzzleNo: 12 });
  const lines = text.split('\n');
  assert.equal(lines[0], 'Daily Games · Connections NBA #12');
  assert.equal(lines.length, 3);
  assert.equal(lines[1], [LEVEL_EMOJI[0], LEVEL_EMOJI[0], LEVEL_EMOJI[3], LEVEL_EMOJI[3]].join(''));
  assert.equal(lines[2], LEVEL_EMOJI[0].repeat(4));
});
