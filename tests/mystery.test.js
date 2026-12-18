// Unit tests for the Mystery player logic (src/games/mystery/logic.js + attributes.js). Run: node --test tests/mystery.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mulberry32, hashString } from '../src/engine/seed.js';
import '../src/games/mystery/strings.js';
import { attributesFor, lastTeamId } from '../src/games/mystery/attributes.js';
import {
  MAX_GUESSES, MIN_DAILY_POOL, answerPool, pickAnswer, evaluateGuess, isWin, hintFor, shareText, buildResult,
} from '../src/games/mystery/logic.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = join(HERE, 'fixtures');
const readJSON = (...parts) => JSON.parse(readFileSync(join(FIX, ...parts), 'utf8'));

function indexData(sport, teams, players) {
  return {
    sport, teams, players,
    teamById: new Map(teams.map((x) => [x.id, x])),
    playerById: new Map(players.map((x) => [x.id, x])),
  };
}
const load = (sport, dir = sport) => indexData(sport, readJSON(dir, 'teams.json'), readJSON(dir, 'players.json'));
const byName = (data, name) => {
  const p = data.players.find((x) => x.name === name);
  assert.ok(p, `fixture player ${name}`);
  return p;
};
const cell = (row, key) => {
  const c = row.find((x) => x.key === key);
  assert.ok(c, `cell ${key}`);
  return c;
};

const NBA = load('nba');
const FB = load('football');
const LOL = load('lol', 'mystery/lol');
const OLY = load('olympics', 'mystery/olympics');

test('every sport has attributes with unique keys and en/fr/de labels', () => {
  for (const sport of ['nba', 'football', 'lol', 'olympics']) {
    const attrs = attributesFor(sport);
    assert.ok(attrs.length >= 5, `${sport} has attributes`);
    assert.equal(new Set(attrs.map((a) => a.key)).size, attrs.length, `${sport} keys unique`);
    for (const a of attrs) {
      for (const lang of ['en', 'fr', 'de']) assert.ok(a.label[lang], `${sport}.${a.key} label ${lang}`);
      assert.equal(typeof a.value, 'function');
      assert.equal(typeof a.compare, 'function');
    }
  }
  assert.deepEqual(attributesFor('chess'), []);
});

test('daily answer is deterministic for the same rng and drawn from fame >= 70', () => {
  const a1 = pickAnswer(NBA, mulberry32(hashString('2026-12-18:mystery:nba')), 'daily');
  const a2 = pickAnswer(NBA, mulberry32(hashString('2026-12-18:mystery:nba')), 'daily');
  assert.equal(a1.id, a2.id);
  assert.ok(a1.fame >= 70);
  for (let seed = 1; seed <= 30; seed++) {
    const p = pickAnswer(FB, mulberry32(seed), 'daily');
    assert.ok(p.fame >= 70, `${p.name} fame ${p.fame}`);
  }
});

test('daily pool widens to fame >= 50 when too few famous players; practice goes to 40', () => {
  const mk = (id, fame) => ({ id, name: id, fame, stints: [{ teamId: 'x', from: 2000, to: null }] });
  const players = [
    ...Array.from({ length: MIN_DAILY_POOL }, (_, i) => mk(`hi${i}`, 75)),
    mk('mid', 60), mk('low', 45), mk('tiny', 20),
  ];
  const data = indexData('nba', [], players);
  assert.ok(answerPool(data, 'daily').every((p) => p.fame >= 70), 'enough famous: only >= 70');
  assert.equal(answerPool(data, 'daily').length, MIN_DAILY_POOL);

  const few = indexData('nba', [], [mk('a', 60), mk('b', 45), mk('c', 20)]);
  assert.deepEqual(answerPool(few, 'daily').map((p) => p.id), ['a']);
  assert.deepEqual(answerPool(few, 'practice').map((p) => p.id).sort(), ['a', 'b']);
  for (let seed = 1; seed <= 20; seed++) assert.equal(pickAnswer(few, mulberry32(seed), 'daily').id, 'a');
});

test('NBA: team, conference, position, height, born, number and draft compare Kobe to LeBron', () => {
  const kobe = byName(NBA, 'Kobe Bryant');
  const lebron = byName(NBA, 'LeBron James');
  const row = evaluateGuess(kobe, lebron, NBA, attributesFor('nba'));
  assert.equal(row.length, attributesFor('nba').length);
  assert.deepEqual([cell(row, 'team').status, cell(row, 'team').dir], ['ok', null], 'both ended at LAL');
  assert.equal(cell(row, 'conference').status, 'ok');
  assert.equal(cell(row, 'position').status, 'close', 'G vs F/G overlap');
  assert.deepEqual([cell(row, 'height').status, cell(row, 'height').dir], ['bad', 'up'], '198 vs 206 cm');
  assert.deepEqual([cell(row, 'born').status, cell(row, 'born').dir], ['bad', 'up'], '1978 vs 1984');
  assert.deepEqual([cell(row, 'number').status, cell(row, 'number').dir], ['close', 'down'], '24 vs 23');
  assert.deepEqual([cell(row, 'draft').status, cell(row, 'draft').dir], ['bad', 'down'], 'pick 13 vs 1');
  assert.equal(cell(row, 'team').display.team.short, 'LAL');
});

test('NBA: last team is close when the answer ever played for the guessed last team', () => {
  const shaq = byName(NBA, "Shaquille O'Neal");
  const kobe = byName(NBA, 'Kobe Bryant');
  assert.equal(lastTeamId(shaq), 'nba-bos');
  assert.equal(cell(evaluateGuess(kobe, shaq, NBA, attributesFor('nba')), 'team').status, 'close', 'Shaq played for LAL');
  assert.equal(cell(evaluateGuess(shaq, kobe, NBA, attributesFor('nba')), 'team').status, 'bad', 'Kobe never played for BOS');
  assert.equal(cell(evaluateGuess(shaq, kobe, NBA, attributesFor('nba')), 'conference').status, 'bad', 'east vs west');
});

test('NBA: a missing attribute on either side is shown as unknown (na)', () => {
  const kobe = byName(NBA, 'Kobe Bryant');
  const noHeight = { ...byName(NBA, 'LeBron James'), heightCm: undefined };
  const row = evaluateGuess(kobe, noHeight, NBA, attributesFor('nba'));
  assert.equal(cell(row, 'height').status, 'na');
  assert.equal(cell(row, 'height').display.text, '198 cm');
});

test('NBA: an undrafted guess only matches an undrafted answer', () => {
  const kobe = byName(NBA, 'Kobe Bryant');
  const undrafted = { ...byName(NBA, 'LeBron James'), extra: { draft: { year: null, pick: null } } };
  const row = evaluateGuess(kobe, undrafted, NBA, attributesFor('nba'));
  assert.equal(cell(row, 'draft').status, 'bad');
  assert.equal(cell(row, 'draft').display.text, '#13');
  const bothUndrafted = evaluateGuess(undrafted, undrafted, NBA, attributesFor('nba'));
  assert.equal(cell(bothUndrafted, 'draft').status, 'ok');
  assert.equal(cell(bothUndrafted, 'draft').display.text, 'Undrafted');
});

test('football: nationality, club, league, position, born, number', () => {
  const mbappe = byName(FB, 'Kylian Mbappé');
  const zidane = byName(FB, 'Zinedine Zidane');
  const row = evaluateGuess(mbappe, zidane, FB, attributesFor('football'));
  assert.equal(cell(row, 'nationality').status, 'ok', 'both fr');
  assert.equal(cell(row, 'club').status, 'ok', 'both last at Real Madrid');
  const zlatan = byName(FB, 'Zlatan Ibrahimović');
  assert.equal(cell(evaluateGuess(mbappe, zlatan, FB, attributesFor('football')), 'club').status, 'bad', 'Zlatan never at Real Madrid');
  const lizarazu = byName(FB, 'Bixente Lizarazu');
  assert.equal(cell(evaluateGuess(zidane, lizarazu, FB, attributesFor('football')), 'club').status, 'bad', 'Lizarazu: Bayern, not Madrid');
  const ronaldo = byName(FB, 'Cristiano Ronaldo');
  assert.equal(cell(evaluateGuess(ronaldo, zidane, FB, attributesFor('football')), 'club').status, 'bad', 'Ronaldo last at Al Nassr; Zidane never there');
  assert.equal(cell(row, 'league').status, 'ok', 'La Liga');
  assert.equal(cell(row, 'position').status, 'bad', 'FW vs MF');
  assert.deepEqual([cell(row, 'born').status, cell(row, 'born').dir], ['bad', 'down']);
  assert.deepEqual([cell(row, 'number').status, cell(row, 'number').dir], ['bad', 'down'], '10 vs 5');
  assert.deepEqual(cell(row, 'nationality').display.flags, ['fr']);
});

test('football: shared non-main nationality is close; positions overlap is close', () => {
  const ronaldinho = byName(FB, 'Ronaldinho');
  const messi = byName(FB, 'Lionel Messi');
  const row = evaluateGuess(ronaldinho, messi, FB, attributesFor('football'));
  assert.equal(cell(row, 'position').status, 'close', 'FW MF vs FW');
  assert.equal(cell(row, 'nationality').status, 'bad', 'br vs ar');
  const dual = { ...ronaldinho, nationality: ['br', 'fr'] };
  const frenchman = { ...messi, nationality: ['ar', 'fr'] };
  assert.equal(cell(evaluateGuess(dual, frenchman, FB, attributesFor('football')), 'nationality').status, 'close');
});

test('LoL: team, league, role, nationality, born, worlds on the fixture', () => {
  const caps = byName(LOL, 'Caps');
  const faker = byName(LOL, 'Faker');
  const row = evaluateGuess(caps, faker, LOL, attributesFor('lol'));
  assert.equal(cell(row, 'team').status, 'bad', 'G2 vs T1');
  assert.equal(cell(row, 'league').status, 'bad', 'LEC vs LCK');
  assert.equal(cell(row, 'role').status, 'ok', 'mid');
  assert.equal(cell(row, 'role').display.text, 'Mid');
  assert.equal(cell(row, 'nationality').status, 'bad');
  assert.deepEqual([cell(row, 'born').status, cell(row, 'born').dir], ['close', 'down'], '1998 vs 1996, within 2');
  assert.deepEqual([cell(row, 'worlds').status, cell(row, 'worlds').dir], ['bad', 'up'], '4 vs 9 appearances');
});

test('LoL: same region but another league is close; role overlap is close', () => {
  const teams = [...LOL.teams, { id: 'lol-lpl-x', name: 'LPL Team', short: 'LPL', league: 'lpl', group: 'kr', colours: ['#000', '#fff'] }];
  const data = indexData('lol', teams, [
    ...LOL.players,
    { id: 'lol-x', name: 'Xiaohu', fame: 70, nationality: ['cn'], born: '1995', positions: ['top'], stints: [{ teamId: 'lol-lpl-x', from: 2015, to: null }], honours: [], stats: {} },
  ]);
  const xiaohu = byName(data, 'Xiaohu');
  const faker = byName(data, 'Faker');
  const row = evaluateGuess(xiaohu, faker, data, attributesFor('lol'));
  assert.equal(cell(row, 'league').status, 'close', 'LPL vs LCK, both Korea region');
  assert.equal(cell(row, 'role').status, 'bad', 'top vs mid');
  const jensen = byName(LOL, 'Jensen');
  assert.equal(cell(evaluateGuess(jensen, byName(LOL, 'Caps'), LOL, attributesFor('lol')), 'role').status, 'close', 'top MID vs mid');
});

test('Olympics: sport, season, country, first Games (±8), golds (±1), medals (±2)', () => {
  const biles = byName(OLY, 'Simone Biles');
  const riner = byName(OLY, 'Teddy Riner');
  const hanyu = byName(OLY, 'Yuzuru Hanyu');
  const row = evaluateGuess(biles, riner, OLY, attributesFor('olympics'));
  assert.equal(cell(row, 'sport').status, 'bad');
  assert.equal(cell(row, 'season').status, 'ok', 'both summer');
  assert.equal(cell(row, 'country').status, 'bad', 'USA vs FRA');
  assert.deepEqual([cell(row, 'firstGames').status, cell(row, 'firstGames').dir], ['close', 'down'], '2016 vs 2008');
  assert.deepEqual([cell(row, 'golds').status, cell(row, 'golds').dir], ['close', 'up'], '2 vs 3 golds');
  assert.deepEqual([cell(row, 'medals').status, cell(row, 'medals').dir], ['bad', 'down'], '7 vs 3 medals');
  assert.equal(cell(evaluateGuess(hanyu, biles, OLY, attributesFor('olympics')), 'season').status, 'bad', 'winter vs summer');
});

test('Olympics: a Games "both" season is close to either', () => {
  const both = { ...byName(OLY, 'Yuzuru Hanyu'), extra: { season: 'both' } };
  const hanyu = byName(OLY, 'Yuzuru Hanyu');
  assert.equal(cell(evaluateGuess(hanyu, both, OLY, attributesFor('olympics')), 'season').status, 'close');
});

test('Olympics: country is close when the answer represented the guessed country', () => {
  const biles = byName(OLY, 'Simone Biles');
  const twoNations = { ...byName(OLY, 'Teddy Riner'), stints: [{ teamId: 'oly-usa', from: 2000, to: 2005 }, { teamId: 'oly-fra', from: 2008, to: 2024 }] };
  assert.equal(cell(evaluateGuess(biles, twoNations, OLY, attributesFor('olympics')), 'country').status, 'close');
});

test('evaluateGuess on an exact match is all ok', () => {
  const lebron = byName(NBA, 'LeBron James');
  const row = evaluateGuess(lebron, lebron, NBA, attributesFor('nba'));
  assert.ok(row.every((c) => c.status === 'ok'), JSON.stringify(row.map((c) => c.status)));
  assert.ok(isWin(lebron, lebron));
  assert.ok(!isWin(byName(NBA, 'Kobe Bryant'), lebron));
});

test('hintFor reveals the lowest-ranked attribute the answer has', () => {
  const lebron = byName(NBA, 'LeBron James');
  const hint = hintFor(lebron, NBA, attributesFor('nba'));
  assert.equal(hint.key, 'position');
  assert.equal(hint.value(lebron, NBA).text, 'F / G');
  const noPositions = { ...lebron, positions: [] };
  assert.equal(hintFor(noPositions, NBA, attributesFor('nba')).key, 'conference');
});

test('shareText: header with score and hint mark, one line of squares per guess', () => {
  const lebron = byName(NBA, 'LeBron James');
  const kobe = byName(NBA, 'Kobe Bryant');
  const attrs = attributesFor('nba');
  const rows = [evaluateGuess(kobe, lebron, NBA, attrs), evaluateGuess(lebron, lebron, NBA, attrs)];
  const text = shareText({ sportName: 'NBA', puzzleNo: 12, guessRows: rows, won: true, hinted: true });
  const [head, l1, l2] = text.split('\n');
  assert.equal(head, 'Daily Games · Mystery player NBA #12 2/8 💡');
  assert.equal(l2, '🟩'.repeat(attrs.length));
  assert.equal([...l1].filter((ch) => ch === '🟩').length, 2, 'team and conference match');
  assert.equal([...l1].filter((ch) => ch === '🟨').length, 2, 'position and number close');
  assert.equal([...l1].length, attrs.length, 'one square per attribute');
  assert.equal(text.split('\n').length, 3);
});

test('shareText: lost game shows X/8 and no hint mark when not hinted', () => {
  const lebron = byName(NBA, 'LeBron James');
  const attrs = attributesFor('nba');
  const rows = Array.from({ length: MAX_GUESSES }, () => evaluateGuess(byName(NBA, 'Kobe Bryant'), lebron, NBA, attrs));
  const text = shareText({ sportName: 'NBA', puzzleNo: 3, guessRows: rows, won: false, hinted: false });
  assert.equal(text.split('\n')[0], 'Daily Games · Mystery player NBA #3 X/8');
  assert.equal(text.split('\n').length, MAX_GUESSES + 1);
});

test('buildResult: won sets numeric guesses; lost scores X and records no best', () => {
  const lebron = byName(NBA, 'LeBron James');
  const attrs = attributesFor('nba');
  const rows = [evaluateGuess(lebron, lebron, NBA, attrs)];
  const won = buildResult({ answer: lebron, guessRows: rows, won: true, hinted: false, puzzleNo: 5, sportName: 'NBA' });
  assert.equal(won.won, true);
  assert.equal(won.score, 1);
  assert.equal(won.numeric, 1);
  assert.equal(won.higherIsBetter, false);
  assert.equal(won.answer, 'LeBron James');
  assert.match(won.shareText, /^Daily Games · Mystery player NBA #5 1\/8\n/);

  const lost = buildResult({ answer: lebron, guessRows: rows, won: false, hinted: true, puzzleNo: 5, sportName: 'NBA' });
  assert.equal(lost.score, 'X');
  assert.equal('numeric' in lost, false);
  assert.match(lost.shareText, /X\/8 💡$/m);
});
