import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  pickList, buildIndex, newGame, tryAnswer, isWon, squares, shareText, formatTime, formatClock,
} from '../src/games/fill-list/logic.js';
import { mulberry32, hashString } from '../src/engine/seed.js';

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const basic = load('./fixtures/fill-list/lists.json')[0];
const nbaLists = load('./fixtures/nba/lists.json');

test('accent-insensitive: "modric" fills the Modrić row, once', () => {
  const g = newGame(basic);
  assert.deepEqual(tryAnswer(g, 'modric'), [0]);
  assert.deepEqual(tryAnswer(g, 'Luka Modrić'), []);
  assert.deepEqual(tryAnswer(g, 'Luka Modric'), []);
});

test('typing a franchise name fills every row that accepts it', () => {
  const g = newGame(basic);
  assert.deepEqual(tryAnswer(g, 'Lakers'), [2, 3]);
  assert.equal(g.found.size, 2);
  assert.equal(isWon(g), false);
});

test('no double fill: rows already found are never reported again', () => {
  const g = newGame(basic);
  assert.deepEqual(tryAnswer(g, 'Lakers'), [2, 3]);
  assert.deepEqual(tryAnswer(g, 'Lakers'), []);
  assert.deepEqual(tryAnswer(g, 'Los Angeles Lakers'), []);
  assert.equal(g.found.size, 2);
});

test('matching ignores case, punctuation and spacing', () => {
  const g = newGame(basic);
  assert.deepEqual(tryAnswer(g, '  LIONEL   messi. '), [1]);
});

test('empty, punctuation-only and unknown input fill nothing', () => {
  const g = newGame(basic);
  assert.deepEqual(tryAnswer(g, ''), []);
  assert.deepEqual(tryAnswer(g, ' ... '), []);
  assert.deepEqual(tryAnswer(g, 'Bulls'), []);
  assert.equal(g.found.size, 0);
});

test('the answer cell text is accepted even when accept does not list it', () => {
  const list = {
    id: 'x', title: { en: 'x' }, answerCol: 1, minutes: 1,
    rows: [{ cells: ['1', 'Sébastien Loeb', 'x'], accept: [] }, { cells: ['2', 'Other', 'y'], accept: [] }],
  };
  const g = newGame(list);
  assert.deepEqual(tryAnswer(g, 'sebastien loeb'), [0]);
});

test('NBA fixture: Lakers fill their title rows only, not runner-up mentions', () => {
  const g = newGame(nbaLists[0]);
  assert.equal(tryAnswer(g, 'Lakers').length, 5);
  assert.equal(tryAnswer(g, 'Pistons').length, 2);
  assert.equal(tryAnswer(g, 'Sixers').length, 1);
  assert.equal(g.found.size, 8);
  assert.equal(isWon(g), false);
});

test('isWon once every row is found', () => {
  const g = newGame(basic);
  tryAnswer(g, 'Modric');
  tryAnswer(g, 'Messi');
  tryAnswer(g, 'Lakers');
  assert.equal(isWon(g), true);
});

test('saved progress keeps only valid row indexes', () => {
  const g = newGame(basic, [0, 2, 99, -1, 2.5]);
  assert.deepEqual([...g.found], [0, 2]);
});

test('buildIndex maps normalised names to ascending row indexes', () => {
  const index = buildIndex(basic);
  assert.deepEqual(index.get('lakers'), [2, 3]);
  assert.deepEqual(index.get('modric'), [0]);
  assert.equal(index.get('nope'), undefined);
});

test('pickList is deterministic for the same seed', () => {
  const lists = nbaLists;
  const a = pickList(lists, mulberry32(hashString('2026-12-18:fill-list:nba')));
  const b = pickList(lists, mulberry32(hashString('2026-12-18:fill-list:nba')));
  assert.equal(a, b);
  assert.throws(() => pickList([], mulberry32(1)));
});

test('squares: 10 tiles, green share proportional', () => {
  assert.equal(squares(0, 80), '⬛'.repeat(10));
  assert.equal(squares(80, 80), '🟩'.repeat(10));
  assert.equal(squares(54, 80), '🟩'.repeat(7) + '⬛'.repeat(3));
  assert.equal(squares(5, 0), '⬛'.repeat(10));
});

test('times: m:ss for summaries, mm:ss for the clock', () => {
  assert.equal(formatTime(372), '6:12');
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatClock(480), '08:00');
  assert.equal(formatClock(-3), '00:00');
  assert.equal(formatClock(59.9), '00:59');
});

test('shareText: header, score with elapsed time, then the bar', () => {
  const text = shareText({ sportLabel: 'NBA', puzzleNo: 12, title: 'NBA champions', found: 54, total: 80, elapsedSec: 372 });
  assert.equal(text, 'Daily Games · Fill the list NBA #12\nNBA champions 54/80 ⏱ 6:12\n' + '🟩'.repeat(7) + '⬛'.repeat(3));
});
