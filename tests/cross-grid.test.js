import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mulberry32, hashString } from '../src/engine/seed.js';
import { buildCriteria } from '../src/games/cross-grid/criteria.js';
import {
  makePuzzle, isValidAnswer, newState, guess, giveUp, score, shareText, duoWinner, winningLine, MAX_GUESSES,
} from '../src/games/cross-grid/logic.js';

/* Same shape as engine/data.js loadSport(), read from the fixtures instead of fetch. */
function fromObjects(sport, teams, players, editions = null) {
  for (const p of players) p.names ??= [p.name, ...(p.aliases ?? [])];
  return {
    sport, teams, players,
    teamById: new Map(teams.map((x) => [x.id, x])),
    playerById: new Map(players.map((x) => [x.id, x])),
    extra: { editions: editions ? new Map(editions.map((e) => [e.id, e])) : null },
  };
}
function loadFixture(sport) {
  const read = (f) => JSON.parse(readFileSync(new URL(`./fixtures/${sport}/${f}.json`, import.meta.url), 'utf8'));
  return fromObjects(sport, read('teams'), read('players'));
}

const SEED = (sport) => mulberry32(hashString(`2026-12-18:cross-grid:${sport}`));

test('same seed gives the same grid (daily determinism)', () => {
  for (const sport of ['nba', 'football']) {
    const data = loadFixture(sport);
    const a = makePuzzle(data, SEED(sport));
    const b = makePuzzle(data, SEED(sport));
    assert.ok(a, `${sport}: a grid is built from the fixtures`);
    assert.equal(a.sig, b.sig);
    assert.deepEqual(a.cells.map((c) => c.ids), b.cells.map((c) => c.ids));
    assert.deepEqual(a.solution, b.solution);
  }
});

test('different seeds can give different grids', () => {
  const data = loadFixture('nba');
  const sigs = new Set();
  for (let s = 1; s <= 8; s++) sigs.add(makePuzzle(data, mulberry32(s)).sig);
  assert.ok(sigs.size > 1);
});

test('every cell has at least one valid answer (fixtures)', () => {
  for (const sport of ['nba', 'football']) {
    const data = loadFixture(sport);
    const puzzle = makePuzzle(data, SEED(sport));
    assert.equal(puzzle.cells.length, 9);
    puzzle.cells.forEach((cell, i) => {
      assert.ok(cell.ids.length >= 1, `${sport} cell ${i} has an answer`);
      for (const id of cell.ids) assert.ok(isValidAnswer(puzzle, i, data.playerById.get(id)), `${sport} ${id} fits cell ${i}`);
    });
  }
});

test('the solution uses 9 distinct players, each fitting its cell', () => {
  const data = loadFixture('nba');
  const puzzle = makePuzzle(data, SEED('nba'));
  assert.equal(new Set(puzzle.solution).size, 9);
  puzzle.solution.forEach((id, i) => assert.ok(isValidAnswer(puzzle, i, data.playerById.get(id)), `cell ${i}`));
});

test('rows and columns are distinct criteria; no two position criteria cross', () => {
  const data = loadFixture('football');
  const puzzle = makePuzzle(data, SEED('football'));
  const ids = [...puzzle.rows, ...puzzle.cols].map((c) => c.id);
  assert.equal(new Set(ids).size, 6);
  const rowPos = puzzle.rows.some((c) => c.kind === 'position');
  const colPos = puzzle.cols.some((c) => c.kind === 'position');
  assert.ok(!(rowPos && colPos));
});

test('answer validation uses both the row and the column', () => {
  const data = loadFixture('nba');
  const puzzle = makePuzzle(data, SEED('nba'));
  const p = data.playerById.get(puzzle.cells[0].ids[0]);
  assert.equal(isValidAnswer(puzzle, 0, p), true);
  const outsider = data.players.find((x) => !puzzle.rows[0].test(x) || !puzzle.cols[0].test(x));
  assert.equal(isValidAnswer(puzzle, 0, outsider), false);
  assert.equal(isValidAnswer(puzzle, 0, undefined), false);
});

test('criteria cover the sport attributes and labels resolve to data', () => {
  const data = loadFixture('nba');
  const criteria = buildCriteria(data, { year: 2026 });
  const kinds = new Set(criteria.map((c) => c.kind));
  assert.ok(kinds.has('team'));
  assert.ok(kinds.has('nationality'));
  assert.ok(kinds.has('honour'));
  for (const c of criteria) {
    assert.ok(c.members.length >= 3);
    assert.ok(c.label && typeof c.label === 'object');
    assert.equal(c.members.every((i) => c.test(data.players[i])), true, c.id);
  }
});

test('era criteria cover every decade the stint overlaps', () => {
  const data = fromObjects('nba',
    [{ id: 'nba-a', name: 'A', short: 'A', country: 'us', group: 'east' }],
    Array.from({ length: 3 }, (_, i) => ({
      id: `nba-p${i}`, name: `P${i}`, fame: 50, nationality: ['us'], positions: ['G'],
      stints: [{ teamId: 'nba-a', from: 1988, to: 1995 }], honours: [],
    })));
  const eras = buildCriteria(data, { year: 2026 }).filter((c) => c.kind === 'era').map((c) => c.id).sort();
  assert.deepEqual(eras, ['era:1980', 'era:1990']);
});

test('solo: right answers fill cells, wrong ones use a guess, placed players are used once', () => {
  const data = loadFixture('nba');
  const puzzle = makePuzzle(data, SEED('nba'));
  let s = newState(puzzle);
  const good = puzzle.solution[0];
  const bad = data.players.find((p) => !isValidAnswer(puzzle, 1, p));

  let r = guess(s, puzzle, data, 1, bad.id);
  assert.equal(r.ok, false);
  assert.equal(r.state.guesses, 1);
  s = r.state;
  assert.deepEqual(s.cells[1].miss, [bad.id]);
  assert.equal(guess(s, puzzle, data, 1, bad.id).error, 'tried', 'same player refused for the same cell');

  r = guess(s, puzzle, data, 0, good);
  assert.equal(r.ok, true);
  s = r.state;
  assert.equal(s.cells[0].pid, good);
  assert.equal(guess(s, puzzle, data, 2, good).error, 'used', 'a placed player cannot be used again');
  assert.equal(guess(s, puzzle, data, 0, bad.id).error, 'filled');
  assert.equal(guess(s, puzzle, data, 1, 'nope').error, 'unknown');
  assert.equal(s.guesses, 2, 'refused guesses do not count');
});

test('solo: the game ends after 9 guesses and when all 9 cells are filled', () => {
  const data = loadFixture('nba');
  const puzzle = makePuzzle(data, SEED('nba'));
  let s = newState(puzzle);
  for (let i = 0; i < 9; i++) {
    const r = guess(s, puzzle, data, i, puzzle.solution[i]);
    assert.equal(r.ok, true);
    s = r.state;
  }
  assert.equal(s.finished, true);
  assert.equal(score(s, data).won, true);
  assert.equal(score(s, data).filled, 9);

  let t = newState(puzzle);
  const wrong = data.players.filter((p) => !isValidAnswer(puzzle, 0, p));
  for (let i = 0; i < MAX_GUESSES; i++) t = guess(t, puzzle, data, 0, wrong[i].id).state;
  assert.equal(t.finished, true);
  assert.equal(score(t, data).won, false);
  assert.equal(guess(t, puzzle, data, 0, puzzle.solution[0]).error, 'finished');
});

test('give up ends the game and keeps the input state', () => {
  const data = loadFixture('nba');
  const puzzle = makePuzzle(data, SEED('nba'));
  const s = newState(puzzle);
  const g = giveUp(s);
  assert.equal(g.finished, true);
  assert.equal(s.finished, false);
});

test('scoring: filled cells and rarity (100 − fame) per correct cell', () => {
  const data = loadFixture('nba');
  const puzzle = makePuzzle(data, SEED('nba'));
  let s = newState(puzzle);
  s = guess(s, puzzle, data, 0, puzzle.solution[0]).state;
  s = guess(s, puzzle, data, 4, puzzle.solution[4]).state;
  const sc = score(s, data);
  const expected = 100 - data.playerById.get(puzzle.solution[0]).fame + 100 - data.playerById.get(puzzle.solution[4]).fame;
  assert.equal(sc.filled, 2);
  assert.equal(sc.rarity, expected);
  assert.equal(sc.won, false);
  assert.deepEqual(sc.correct.map((x) => (x ? 1 : 0)), [1, 0, 0, 0, 1, 0, 0, 0, 0]);
});

test('share text: title line then three rows of square marks', () => {
  const data = loadFixture('nba');
  const puzzle = makePuzzle(data, SEED('nba'));
  let s = newState(puzzle);
  s = guess(s, puzzle, data, 0, puzzle.solution[0]).state;
  const text = shareText({ sportName: 'NBA', puzzleNo: 3, state: s, data });
  const [title, ...rows] = text.split('\n');
  assert.equal(title, `Daily Games · Cross grid NBA #3 1/9 · rarity ${score(s, data).rarity}`);
  assert.deepEqual(rows, ['✅❌❌', '❌❌❌', '❌❌❌']);
});

test('two players: every guess passes the turn; right answers claim cells; a line of three wins', () => {
  const data = loadFixture('nba');
  const puzzle = makePuzzle(data, SEED('nba'));
  const sol = puzzle.solution;
  // a wrong player for cell 1 that is not needed by the script below
  const wrong = data.players.find((p) => !isValidAnswer(puzzle, 1, p) && !sol.includes(p.id));
  assert.ok(wrong);

  let s = newState(puzzle, 'duo');
  let r = guess(s, puzzle, data, 0, sol[0]); // X claims 0 (top-left)
  assert.equal(r.ok, true);
  s = r.state;
  assert.equal(s.cells[0].owner, 'X');
  assert.equal(s.turn, 'O');

  r = guess(s, puzzle, data, 1, wrong.id); // O misses on 1: turn passes to X, cell stays open
  assert.equal(r.ok, false);
  s = r.state;
  assert.equal(s.cells[1].owner, null);
  assert.equal(s.cells[1].pid, null);
  assert.equal(s.turn, 'X');

  s = guess(s, puzzle, data, 4, sol[4]).state; // X claims 4 (centre)
  s = guess(s, puzzle, data, 2, sol[2]).state; // O claims 2
  assert.equal(s.finished, false);
  s = guess(s, puzzle, data, 8, sol[8]).state; // X claims 8: diagonal 0-4-8
  assert.equal(s.winner, 'X');
  assert.equal(s.finished, true);
  assert.deepEqual(winningLine(s), [0, 4, 8]);
  assert.equal(guess(s, puzzle, data, 3, sol[3]).error, 'finished');
});

test('two players: winner detection on lines and draw on a full board', () => {
  const base = newState({ sig: 'x' }, 'duo');
  const owners = (list) => {
    const st = JSON.parse(JSON.stringify(base));
    for (const [i, o] of list) st.cells[i] = { pid: `p${i}`, owner: o, miss: [] };
    return st;
  };
  assert.equal(duoWinner(owners([[0, 'X'], [4, 'X'], [8, 'X']])), 'X');
  assert.deepEqual(winningLine(owners([[2, 'O'], [4, 'O'], [6, 'O']])), [2, 4, 6]);
  assert.equal(duoWinner(owners([[0, 'X'], [1, 'O']])), null);
  const full = owners([[0, 'X'], [1, 'O'], [2, 'X'], [3, 'O'], [4, 'X'], [5, 'O'], [6, 'O'], [7, 'X'], [8, 'O']]);
  assert.equal(duoWinner(full), 'draw');
});

test('olympics criteria: editions, gold × country and country × sport', () => {
  const sports = ['athletics', 'swimming', 'fencing'];
  const nocs = ['us', 'fr', 'jp', 'de'];
  const teams = nocs.map((cc) => ({ id: `oly-${cc}`, name: cc.toUpperCase(), short: cc.toUpperCase(), country: cc, league: 'oly', group: 'eu', colours: ['#111111', '#eeeeee'] }));
  const editions = [{ id: '2008-summer', year: 2008, season: 'summer', city: 'Beijing', country: 'cn' }, { id: '2012-summer', year: 2012, season: 'summer', city: 'London', country: 'gb' }];
  const players = Array.from({ length: 120 }, (_, i) => {
    const cc = nocs[i % nocs.length];
    const sport = sports[i % sports.length];
    const medal = i % 3 === 0 ? 'gold' : 'silver';
    return {
      id: `oly-a${i}`, name: `Athlete ${i}`, aliases: [], fame: (i * 37) % 100, nationality: [cc], positions: [sport], born: null,
      stints: [{ teamId: `oly-${cc}`, from: 2008, to: 2012 }],
      honours: [{ kind: medal, edition: editions[i % 2].id, event: 'final' }], stats: {}, extra: {},
    };
  });
  const data = fromObjects('olympics', teams, players, editions);
  const criteria = buildCriteria(data, { year: 2026 });
  const kinds = new Set(criteria.map((c) => c.kind));
  for (const k of ['edition', 'gold-country', 'country-sport', 'position', 'honour', 'nationality']) assert.ok(kinds.has(k), k);
  const ed = criteria.find((c) => c.id === 'ed:2008-summer');
  assert.deepEqual(ed.label.vars.edition, { text: 'Beijing 2008' });
  const puzzle = makePuzzle(data, mulberry32(5));
  assert.ok(puzzle, 'olympics grid is built');
  puzzle.solution.forEach((id, i) => assert.ok(isValidAnswer(puzzle, i, data.playerById.get(id))));
});

test('labels resolve to readable text in the current language', async () => {
  const { labelText } = await import('../src/games/cross-grid/view.js');
  const data = loadFixture('nba');
  const honteam = buildCriteria(data, { year: 2026 }).find((c) => c.kind === 'honour-team');
  if (honteam) assert.match(labelText(honteam.label), /with /);
  assert.equal(labelText({ text: 'Lakers' }), 'Lakers');
  assert.match(labelText({ country: 'fr' }), /France|Frankreich|Fran/);
});

test('generation scales: a synthetic data set gives a grid with valid answers', () => {
  const rng = mulberry32(7);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const teams = Array.from({ length: 40 }, (_, i) => ({
    id: `fb-t${i}`, name: `Team ${i}`, short: `T${i}`, country: 'es', league: pick(['esp', 'ita', 'eng', 'other']), group: 'es', colours: ['#000000', '#ffffff'],
  }));
  const nats = ['fr', 'de', 'es', 'br', 'it', 'ar', 'nl'];
  const players = Array.from({ length: 2000 }, (_, i) => {
    const n = 1 + Math.floor(rng() * 4);
    const stints = [];
    let y = 1980 + Math.floor(rng() * 30);
    for (let k = 0; k < n; k++) {
      stints.push({ teamId: pick(teams).id, from: y, to: y + 1 + Math.floor(rng() * 4) });
      y += 5;
    }
    const honours = rng() < 0.2 ? [{ kind: 'ucl', year: 2000, teamId: stints[0].teamId }] : [];
    return {
      id: `fb-p${i}`, name: `Player ${i}`, aliases: [], fame: Math.floor(rng() * 101),
      nationality: [pick(nats)], positions: [pick(['GK', 'DF', 'MF', 'FW'])], stints, honours, stats: {}, extra: {},
    };
  });
  const data = fromObjects('football', teams, players);
  const puzzle = makePuzzle(data, mulberry32(11));
  assert.ok(puzzle, 'a grid is found');
  assert.equal(new Set(puzzle.solution).size, 9);
  puzzle.solution.forEach((id, i) => assert.ok(isValidAnswer(puzzle, i, data.playerById.get(id))));
});
