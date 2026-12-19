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
  MAX_HINTS, MIN_DAILY_POOL, answerPool, pickAnswer, evaluateGuess, isWin, foundKeys, hintFor, shareText, buildResult,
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

test('the shirt number column is gone; league titles exist for NBA, football and LoL only', () => {
  for (const sport of ['nba', 'football', 'lol', 'olympics']) {
    assert.ok(!attributesFor(sport).some((a) => a.key === 'number'), `${sport} has no number`);
  }
  for (const sport of ['nba', 'football', 'lol']) {
    assert.ok(attributesFor(sport).some((a) => a.key === 'titles'), `${sport} league titles`);
  }
  assert.ok(!attributesFor('olympics').some((a) => a.key === 'titles'), 'olympics: not applicable');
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

test('NBA: position, team, conference, height, born, draft pick and year, retired, titles: Kobe vs LeBron', () => {
  const kobe = byName(NBA, 'Kobe Bryant');
  const lebron = byName(NBA, 'LeBron James');
  const row = evaluateGuess(kobe, lebron, NBA, attributesFor('nba'));
  assert.equal(row.length, attributesFor('nba').length);
  assert.deepEqual([cell(row, 'team').status, cell(row, 'team').dir], ['ok', null], 'both ended at LAL');
  assert.equal(cell(row, 'conference').status, 'ok');
  assert.equal(cell(row, 'position').status, 'close', 'G vs F/G overlap');
  assert.deepEqual([cell(row, 'height').status, cell(row, 'height').dir], ['bad', 'up'], '198 vs 206 cm');
  assert.deepEqual([cell(row, 'born').status, cell(row, 'born').dir], ['bad', 'up'], '1978 vs 1984');
  assert.deepEqual([cell(row, 'draft').status, cell(row, 'draft').dir], ['bad', 'down'], 'pick 13 vs 1');
  assert.deepEqual([cell(row, 'draftYear').status, cell(row, 'draftYear').dir], ['bad', 'up'], 'draft 1996 vs 2003');
  assert.deepEqual([cell(row, 'retired').status, cell(row, 'retired').display.text], ['bad', 'Yes'], 'Kobe retired, LeBron not');
  assert.deepEqual([cell(row, 'titles').status, cell(row, 'titles').dir], ['close', 'down'], '5 vs 4 titles, within 2');
  assert.equal(cell(row, 'titles').display.text, '5');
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

test('NBA: an undrafted guess only matches an undrafted answer (pick, year)', () => {
  const kobe = byName(NBA, 'Kobe Bryant');
  const undrafted = { ...byName(NBA, 'LeBron James'), extra: { draft: { year: null, pick: null } } };
  const row = evaluateGuess(kobe, undrafted, NBA, attributesFor('nba'));
  assert.equal(cell(row, 'draft').status, 'bad');
  assert.equal(cell(row, 'draft').display.text, '#13');
  assert.equal(cell(row, 'draftYear').status, 'bad');
  const bothUndrafted = evaluateGuess(undrafted, undrafted, NBA, attributesFor('nba'));
  assert.equal(cell(bothUndrafted, 'draft').status, 'ok');
  assert.equal(cell(bothUndrafted, 'draft').display.text, 'Undrafted');
  assert.equal(cell(bothUndrafted, 'draftYear').status, 'ok');
});

test('NBA: a missing extra.draft is unknown: a dash (na), never "Undrafted"', () => {
  const kobe = byName(NBA, 'Kobe Bryant');
  const noDraft = { ...byName(NBA, 'LeBron James'), extra: { college: null } };
  const asGuess = evaluateGuess(noDraft, kobe, NBA, attributesFor('nba'));
  for (const key of ['draft', 'draftYear']) {
    assert.equal(cell(asGuess, key).status, 'na', `${key} unknown guess`);
    assert.equal(cell(asGuess, key).display, null, `${key} shows a dash`);
  }
  const asAnswer = evaluateGuess(kobe, noDraft, NBA, attributesFor('nba'));
  assert.equal(cell(asAnswer, 'draftYear').status, 'na', 'unknown answer');
  assert.equal(cell(evaluateGuess(noDraft, noDraft, NBA, attributesFor('nba')), 'draft').status, 'na', 'unknown vs unknown is still unknown');
});

test('NBA: undrafted means pick or year is null inside an existing extra.draft', () => {
  const kobe = byName(NBA, 'Kobe Bryant');
  const pickNull = { ...byName(NBA, 'LeBron James'), extra: { draft: { year: 2000, pick: null } } };
  const yearNull = { ...byName(NBA, 'LeBron James'), extra: { draft: { year: null, pick: 30 } } };
  for (const p of [pickNull, yearNull]) {
    const row = evaluateGuess(p, kobe, NBA, attributesFor('nba'));
    assert.equal(cell(row, 'draft').display.text, 'Undrafted');
    assert.equal(cell(row, 'draftYear').display.text, 'Undrafted');
    assert.equal(cell(row, 'draft').status, 'bad', 'undrafted vs drafted');
  }
  assert.equal(cell(evaluateGuess(pickNull, yearNull, NBA, attributesFor('nba')), 'draftYear').status, 'ok', 'both undrafted');
});

test('NBA: retired means no open stint (to === null)', () => {
  const kobe = byName(NBA, 'Kobe Bryant');
  const curry = byName(NBA, 'Stephen Curry');
  assert.equal(cell(evaluateGuess(kobe, kobe, NBA, attributesFor('nba')), 'retired').display.text, 'Yes');
  assert.equal(cell(evaluateGuess(curry, kobe, NBA, attributesFor('nba')), 'retired').display.text, 'No');
  assert.equal(cell(evaluateGuess(curry, kobe, NBA, attributesFor('nba')), 'retired').status, 'bad');
});

test('football: nationality, club, league, position, born, titles', () => {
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
  assert.deepEqual([cell(row, 'titles').status, cell(row, 'titles').dir], ['bad', 'up'], 'league titles: 0 vs 3');
  assert.deepEqual([cell(row, 'europe').status, cell(row, 'europe').dir], ['close', 'up'], 'European titles: 0 vs 1, within 1');
  assert.deepEqual([cell(row, 'worldCups').status, cell(row, 'worldCups').display.text], ['ok', '1'], 'World Cups: 1 vs 1');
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

test('LoL: team, league, role, nationality, born, worlds, league titles on the fixture', () => {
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
  assert.deepEqual([cell(row, 'titles').status, cell(row, 'titles').display.text], ['ok', '0'], 'no regional titles on either side');
});

test('LoL: league titles count regional-title honours', () => {
  const withTitles = { ...byName(LOL, 'Faker'), honours: [
    { kind: 'regional-title', year: 2015, teamId: 'lol-t1', league: 'lck' },
    { kind: 'regional-title', year: 2016, teamId: 'lol-t1', league: 'lck' },
    { kind: 'worlds', year: 2016, teamId: 'lol-t1' },
  ] };
  const caps = byName(LOL, 'Caps');
  const row = evaluateGuess(caps, withTitles, LOL, attributesFor('lol'));
  assert.deepEqual([cell(row, 'titles').status, cell(row, 'titles').dir, cell(row, 'titles').display.text], ['close', 'up', '0'], 'guess has 0 titles, answer 2: within 2');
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

test('Olympics: sport, season, country, first Games (±8), golds (±1), medals (±2), born (±3)', () => {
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
  assert.deepEqual([cell(row, 'born').status, cell(row, 'born').dir], ['bad', 'down'], '1997 vs 1989, more than 3');
  assert.equal(cell(evaluateGuess(hanyu, biles, OLY, attributesFor('olympics')), 'season').status, 'bad', 'winter vs summer');
});

test('Olympics: last Games is the latest edition or stint end, with its season', () => {
  const biles = byName(OLY, 'Simone Biles');
  const riner = byName(OLY, 'Teddy Riner');
  const hanyu = byName(OLY, 'Yuzuru Hanyu');
  const attrs = attributesFor('olympics');
  const row = evaluateGuess(biles, riner, OLY, attrs);
  assert.equal(cell(row, 'lastGames').display.text, '2024 Summer', 'stint ends 2024, season from extra');
  assert.equal(cell(row, 'lastGames').status, 'ok');
  assert.equal(cell(evaluateGuess(hanyu, biles, OLY, attrs), 'lastGames').display.text, '2022 Winter');
  assert.deepEqual([cell(evaluateGuess(hanyu, biles, OLY, attrs), 'lastGames').status, cell(evaluateGuess(hanyu, biles, OLY, attrs), 'lastGames').dir], ['close', 'up'], '2022 vs 2024, within 4');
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

test('foundKeys: the attributes some guess matched exactly', () => {
  const lebron = byName(NBA, 'LeBron James');
  const kobe = byName(NBA, 'Kobe Bryant');
  const attrs = attributesFor('nba');
  const rows = [evaluateGuess(kobe, lebron, NBA, attrs)];
  const found = foundKeys(rows);
  assert.ok(found.has('team') && found.has('conference'), 'team and conference matched');
  assert.ok(!found.has('position') && !found.has('titles'), 'close is not found');
  assert.equal(foundKeys([]).size, 0);
});

test('hintFor reveals the lowest-ranked attribute the answer has', () => {
  const lebron = byName(NBA, 'LeBron James');
  const attrs = attributesFor('nba');
  const hint = hintFor(lebron, NBA, attrs, [], []);
  assert.equal(hint.key, 'position');
  assert.equal(hint.value(lebron, NBA).text, 'F / G');
  const noPositions = { ...lebron, positions: [] };
  assert.equal(hintFor(noPositions, NBA, attrs, [], []).key, 'conference');
});

test('hintFor skips attributes already found by a guess, and those already hinted', () => {
  const lebron = byName(NBA, 'LeBron James');
  const attrs = attributesFor('nba');
  assert.equal(hintFor(lebron, NBA, attrs, ['position'], []).key, 'conference', 'position found');
  assert.equal(hintFor(lebron, NBA, attrs, ['position', 'conference'], []).key, 'born', 'position and conference found');
  assert.equal(hintFor(lebron, NBA, attrs, [], ['position']).key, 'conference', 'position already hinted');
  assert.equal(hintFor(lebron, NBA, attrs, ['position'], ['conference']).key, 'born', 'both skipped');
  const everything = attrs.map((a) => a.key);
  assert.equal(hintFor(lebron, NBA, attrs, everything, []), null, 'nothing left');
  assert.equal(hintFor(lebron, NBA, attrs, [], everything), null, 'all hinted');
});

test('hintFor only picks attributes the answer has data for', () => {
  const lebron = byName(NBA, 'LeBron James');
  const attrs = attributesFor('nba');
  const bare = { ...lebron, positions: [], stints: lebron.stints, heightCm: undefined, born: null, extra: {} };
  const next = hintFor(bare, NBA, attrs, ['position', 'conference'], []);
  assert.notEqual(next.key, 'height');
  assert.notEqual(next.key, 'born');
  // no draft data is unknown (null), so draft and draft year are never hinted; retired (rank 7) is next
  assert.equal(next.key, 'retired');
  assert.equal(hintFor(bare, NBA, attrs, ['position', 'conference', 'retired'], []).key, 'titles');
});

test('MAX_HINTS is three', () => {
  assert.equal(MAX_HINTS, 3);
});

test('shareText: header with guess count and hint count, one line of squares per guess', () => {
  const lebron = byName(NBA, 'LeBron James');
  const kobe = byName(NBA, 'Kobe Bryant');
  const attrs = attributesFor('nba');
  const rows = [evaluateGuess(kobe, lebron, NBA, attrs), evaluateGuess(lebron, lebron, NBA, attrs)];
  const text = shareText({ sportName: 'NBA', puzzleNo: 12, guessRows: rows, hints: 2 });
  const [head, l1, l2] = text.split('\n');
  assert.equal(head, 'Daily Games · Mystery player NBA #12 2 guesses 💡×2');
  assert.equal(l2, '🟩'.repeat(attrs.length));
  assert.equal([...l1].filter((ch) => ch === '🟩').length, 2, 'team and conference match');
  assert.equal([...l1].filter((ch) => ch === '🟨').length, 2, 'position and titles close');
  assert.equal([...l1].length, attrs.length, 'one square per attribute');
  assert.equal(text.split('\n').length, 3);
});

test('shareText: no hint mark without hints; no maximum on the guess count', () => {
  const lebron = byName(NBA, 'LeBron James');
  const attrs = attributesFor('nba');
  const rows = Array.from({ length: 12 }, () => evaluateGuess(byName(NBA, 'Kobe Bryant'), lebron, NBA, attrs));
  const text = shareText({ sportName: 'NBA', puzzleNo: 3, guessRows: rows, hints: 0 });
  assert.equal(text.split('\n')[0], 'Daily Games · Mystery player NBA #3 12 guesses');
  assert.equal(text.split('\n').length, 13);
});

test('buildResult: a win scores and ranks by the guess count; a give-up has no numeric best', () => {
  const lebron = byName(NBA, 'LeBron James');
  const kobe = byName(NBA, 'Kobe Bryant');
  const attrs = attributesFor('nba');
  const rows = [evaluateGuess(kobe, lebron, NBA, attrs), evaluateGuess(lebron, lebron, NBA, attrs)];
  const won = buildResult({ answer: lebron, guessRows: rows, won: true, hints: 0, puzzleNo: 5, sportName: 'NBA' });
  assert.equal(won.won, true);
  assert.equal(won.score, 2);
  assert.equal(won.numeric, 2);
  assert.equal(won.higherIsBetter, false);
  assert.equal(won.answer, 'LeBron James');
  assert.match(won.shareText, /^Daily Games · Mystery player NBA #5 2 guesses\n/);

  const gaveUp = buildResult({ answer: lebron, guessRows: rows.slice(0, 1), won: false, hints: 1, puzzleNo: 5, sportName: 'NBA' });
  assert.equal(gaveUp.won, false);
  assert.equal(gaveUp.score, 1);
  assert.equal('numeric' in gaveUp, false);
  assert.equal(gaveUp.answer, 'LeBron James', 'the answer is revealed');
  assert.equal(gaveUp.shareText.split('\n')[0], 'Daily Games · Mystery player NBA #5 1 guess 💡×1');
});

test('shareText: "1 guess" singular, "n guesses" otherwise', () => {
  const lebron = byName(NBA, 'LeBron James');
  const attrs = attributesFor('nba');
  const one = [evaluateGuess(lebron, lebron, NBA, attrs)];
  assert.equal(shareText({ sportName: 'NBA', puzzleNo: 1, guessRows: one, hints: 0 }).split('\n')[0], 'Daily Games · Mystery player NBA #1 1 guess');
  const three = Array.from({ length: 3 }, () => evaluateGuess(lebron, lebron, NBA, attrs));
  assert.equal(shareText({ sportName: 'NBA', puzzleNo: 1, guessRows: three, hints: 0 }).split('\n')[0], 'Daily Games · Mystery player NBA #1 3 guesses');
});
