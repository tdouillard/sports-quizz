import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  pickList, buildIndex, newGame, tryAnswer, isWon, squares, shareText, formatTime, formatClock,
  answerGroups, answerKind, suggestionPool, doneSuggestionIds,
} from '../src/games/fill-list/logic.js';
import { searchItems, norm } from '../src/engine/text.js';
import { mulberry32, hashString } from '../src/engine/seed.js';

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const basic = load('./fixtures/fill-list/lists.json')[0];
const nbaLists = load('./fixtures/nba/lists.json');

// sport data in the loadSport shape (names[] filled as data.js does)
const nbaPlayers = load('./fixtures/nba/players.json').map((p) => ({ ...p, names: [p.name, ...(p.aliases ?? [])] }));
const nbaTeams = load('./fixtures/nba/teams.json').map((tm) => ({ ...tm, names: [tm.name, tm.short, ...(tm.aliases ?? [])] }));
const nbaData = { players: nbaPlayers, teams: nbaTeams };
const COUNTRIES = { us: ['United States'], fr: ['France'], de: ['Germany'], ca: ['Canada'], es: ['Spain'] };
const countryNames = (code) => COUNTRIES[code] ?? [code.toUpperCase()];
const answerIds = (pool) => new Set(pool.items.filter((i) => i.rows).map((i) => i.id));
const keysOf = (items) => new Set(items.flatMap((i) => i.names.map((n) => norm(n))));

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

/* ----- autocomplete pool ----- */

const countryList = {
  id: 'c', title: { en: 'Countries' }, answerCol: 1, minutes: 1,
  rows: [
    { cells: ['1', 'France', 'x'], accept: ['France'] },
    { cells: ['2', 'Germany', 'y'], accept: ['Germany', 'Deutschland'] },
  ],
};
const playerList = {
  id: 'p', title: { en: 'Players' }, answerCol: 1, minutes: 1,
  rows: [
    { cells: ['1', 'LeBron James', 'x'], accept: ['LeBron James', 'LeBron', 'King James'] },
    { cells: ['2', 'Kobe Bryant', 'y'], accept: ['Kobe Bryant', 'Kobe'] },
  ],
};
const teamList = {
  id: 't', title: { en: 'Teams' }, answerCol: 1, minutes: 1,
  rows: [
    { cells: ['2020', 'Los Angeles Lakers', 'x'], accept: ['Lakers'] },
    { cells: ['2021', 'Los Angeles Lakers', 'y'], accept: ['Lakers'] },
    { cells: ['1991', 'Chicago Bulls', 'z'], accept: ['Bulls'] },
  ],
};

test('answerGroups: one group per distinct answer, labelled by the answer cell', () => {
  const groups = answerGroups(teamList);
  assert.deepEqual(groups.map((g) => g.label), ['Los Angeles Lakers', 'Chicago Bulls']);
  assert.deepEqual(groups[0].rows, [0, 1]);
  assert.ok(groups[0].names.includes('Lakers'));
});

test('answer type comes from the sport data: countries, players, teams, or unknown', () => {
  const sets = (data) => ({
    players: new Set(data.players.flatMap((p) => p.names.map(norm))),
    teams: new Set(data.teams.flatMap((tm) => tm.names.map(norm))),
    countries: new Set(['france', 'germany']),
  });
  assert.equal(answerKind(answerGroups(playerList), sets(nbaData)), 'players');
  assert.equal(answerKind(answerGroups(teamList), sets(nbaData)), 'teams');
  assert.equal(answerKind(answerGroups(countryList), sets(nbaData)), 'countries');
  assert.equal(answerKind(answerGroups({ ...basic, rows: [{ cells: ['1', 'Atlantis'], accept: [] }] }), sets(nbaData)), null);
});

test('country list: all countries of the data as distractors, each answer once, never a duplicate', () => {
  const pool = suggestionPool(countryList, nbaData, { countryNames });
  assert.equal(pool.kind, 'countries');
  assert.deepEqual(pool.items.filter((i) => i.rows).map((i) => i.label).sort(), ['France', 'Germany']);
  assert.ok(pool.items.some((i) => !i.rows && i.label === 'United States'));
  assert.equal(pool.items.filter((i) => i.label === 'France').length, 1);
  assert.equal(pool.items.filter((i) => i.label === 'Germany').length, 1);
  // typing "fr" offers the answer France, and nothing else in that spelling
  assert.deepEqual(searchItems('fr', pool.items).map((i) => i.label), ['France']);
});

test('player list: distractors are famous players only, never teams', () => {
  const pool = suggestionPool(playerList, nbaData, { countryNames });
  assert.equal(pool.kind, 'players');
  assert.ok(pool.items.some((i) => !i.rows && i.label === 'Michael Jordan'));
  assert.ok(!pool.items.some((i) => i.id.startsWith('t:')));
  assert.ok(!pool.items.some((i) => !i.rows && (i.label === 'LeBron James' || i.label === 'Kobe Bryant')));
  // famous first: fame never rises down the list
  for (let i = 1; i < pool.items.length; i++) assert.ok(pool.items[i - 1].fame >= pool.items[i].fame);
});

test('team list: distractors are teams only; an answer team is not repeated as a distractor', () => {
  const pool = suggestionPool(teamList, nbaData, { countryNames });
  assert.equal(pool.kind, 'teams');
  assert.ok(!pool.items.some((i) => i.id.startsWith('p:')));
  assert.equal(pool.items.filter((i) => i.label === 'Chicago Bulls').length, 1);
  assert.ok(pool.items.some((i) => !i.rows && i.label === 'Golden State Warriors'));
  // "Lakers" finds only the answer, not the Lakers' other names as distractors
  assert.deepEqual(searchItems('lakers', pool.items).map((i) => i.id), ['a:' + norm('Los Angeles Lakers')]);
});

test('no distractor shares a name with an answer', () => {
  for (const list of [countryList, playerList, teamList]) {
    const pool = suggestionPool(list, nbaData, { countryNames });
    const answers = pool.items.filter((i) => i.rows);
    const keys = keysOf(answers);
    for (const d of pool.items.filter((i) => !i.rows)) assert.ok(!d.names.some((n) => keys.has(norm(n))), d.label);
  }
});

test('unknown answers: the pool still mixes famous players and teams (never only the answers)', () => {
  const list = { id: 'u', title: { en: 'u' }, answerCol: 1, minutes: 1, rows: [{ cells: ['1', 'Atlantis'], accept: [] }] };
  const pool = suggestionPool(list, nbaData, { countryNames });
  assert.equal(pool.kind, 'mixed');
  assert.ok(pool.items.some((i) => !i.rows && i.id.startsWith('p:')));
  assert.ok(pool.items.some((i) => !i.rows && i.id.startsWith('t:')));
});

test('found answers leave the dropdown; open ones stay', () => {
  const pool = suggestionPool(teamList, nbaData, { countryNames });
  const g = newGame(teamList);
  assert.equal(doneSuggestionIds(pool.items, g.found).size, 0);
  tryAnswer(g, 'Lakers');
  const done = doneSuggestionIds(pool.items, g.found);
  const lakers = pool.items.find((i) => i.label === 'Los Angeles Lakers');
  assert.ok(done.has(lakers.id));
  assert.ok(!done.has(pool.items.find((i) => i.label === 'Chicago Bulls').id));
  assert.deepEqual([...answerIds(pool)].filter((id) => done.has(id)), [lakers.id]);
});

// real football data (3,400 clubs): the big-pool case
const fbData = {
  players: load('../data/football/players.json').map((p) => ({ ...p, names: [p.name, ...(p.aliases ?? [])] })),
  teams: load('../data/football/teams.json').map((tm) => ({ ...tm, names: [tm.name, tm.short, ...(tm.aliases ?? [])].filter(Boolean) })),
};
const uclList = load('../data/football/lists.json').find((l) => l.id === 'fb-ucl-finals');
const intlCountry = (code) => {
  try { return [new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase())]; } catch { return []; }
};

test('football, UCL winners: "ba" puts Barcelona and Bayern in the first 8 suggestions', () => {
  const pool = suggestionPool(uclList, fbData, { countryNames: intlCountry });
  assert.equal(pool.kind, 'teams');
  const top = searchItems('ba', pool.items, { limit: 8 });
  const has = (name) => top.some((i) => i.names.some((n) => norm(n) === name));
  assert.ok(has('barcelona'), 'Barcelona');
  assert.ok(has('bayern'), 'Bayern');
});

test('football: big team pool is restricted (top 150 distractors) and answers are not pinned', () => {
  const pool = suggestionPool(uclList, fbData, { countryNames: intlCountry });
  const clubs = pool.items.filter((i) => !i.rows);
  assert.ok(clubs.length <= 150, `distractors: ${clubs.length}`);
  // answers rank by the same fame as distractors: no answer is pushed to the top regardless of its fame
  for (let i = 1; i < pool.items.length; i++) assert.ok(pool.items[i - 1].fame >= pool.items[i].fame);
});

test('country list: "sp" shows Spain (a distractor) among the suggestions', () => {
  const list = {
    id: 'c', title: { en: 'Countries' }, answerCol: 1, minutes: 1,
    rows: [{ cells: ['1', 'France', 'x'], accept: ['France'] }, { cells: ['2', 'Germany', 'y'], accept: ['Germany'] }],
  };
  const pool = suggestionPool(list, fbData, { countryNames: intlCountry });
  assert.equal(pool.kind, 'countries');
  assert.ok(searchItems('sp', pool.items, { limit: 8 }).some((i) => i.label === 'Spain'));
});

test('a wrong pick (a distractor) fills nothing, like a wrong typed answer', () => {
  const g = newGame(playerList);
  assert.deepEqual(tryAnswer(g, 'Michael Jordan'), []);
  assert.equal(g.found.size, 0);
});
