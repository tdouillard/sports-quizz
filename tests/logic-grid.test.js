// node --test tests/  (logic grid: solver, generator, clue texts, game state, generated JSON)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const G = pathToFileURL(join(ROOT, 'src/games/logic-grid')).href + '/';
const { buildProblem, enumerate, countSolutions } = await import(G + 'solver.js');
const { generatePuzzle } = await import(G + 'generate.js');
const { entityFromTeam, entityFromEdition, assignNicks, text } = await import(G + 'clues.js');
const logic = await import(G + 'logic.js');
const { mulberry32, hashString, shuffle, pick } = await import(pathToFileURL(join(ROOT, 'src/engine/seed.js')).href);

const readJSON = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const fixtureTeams = (sport) => readJSON(`tests/fixtures/${sport}/teams.json`).filter((t) => t.active !== false);
const fixturePlayers = (sport) => readJSON(`tests/fixtures/${sport}/players.json`);

/* ---------- solver ---------- */

const allPerms = (n) => {
  const out = [];
  const rec = (arr, rest) => { if (!rest.length) { out.push(arr); return; } rest.forEach((x, i) => rec([...arr, x], rest.filter((_, j) => j !== i))); };
  rec([], [...Array(n).keys()]);
  return out;
};

test('solver: empty 2x2 has 4! arrangements; unary pins a team', () => {
  assert.equal(countSolutions(buildProblem(2, 2, []), { limit: 100 }), 24);
  const allow = new Uint8Array([1, 0, 0, 0]);
  assert.equal(countSolutions(buildProblem(2, 2, [{ type: 'un', t: 0, allow }]), { limit: 100 }), 6);
});

test('solver agrees with brute force on random unary / binary / lazy constraints (2x3 grid)', () => {
  const rows = 2, cols = 3, N = 6;
  const perms = allPerms(N); // perm[t] = cell of team t
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let trial = 0; trial < 60; trial++) {
    const cons = [];
    for (let k = 0; k < 4; k++) {
      const t = Math.floor(rnd() * N);
      const allow = new Uint8Array(N).map(() => (rnd() < 0.6 ? 1 : 0));
      cons.push({ type: 'un', t, allow });
    }
    for (let k = 0; k < 3; k++) {
      const a = Math.floor(rnd() * N);
      let b = Math.floor(rnd() * N);
      if (b === a) b = (a + 1) % N;
      const tab = new Uint8Array(N * N).map(() => (rnd() < 0.7 ? 1 : 0));
      cons.push({ type: 'bin', a, b, tab });
    }
    const alphaRow = Math.floor(rnd() * rows);
    cons.push({
      type: 'lazy', teams: [0, 1, 2, 3, 4, 5],
      check: (assign) => { let last = -1; for (let t = 0; t < N; t++) { const c = assign[t]; if (c >= 0 && Math.floor(c / cols) === alphaRow) { if (c % cols <= last) return false; last = c % cols; } } return true; },
    });
    const brute = perms.filter((p) => {
      if (cons.some((k) => k.type === 'un' && !k.allow[p[k.t]])) return false;
      if (cons.some((k) => k.type === 'bin' && !k.tab[p[k.a] * N + p[k.b]])) return false;
      return cons.filter((k) => k.type === 'lazy').every((k) => k.check(p));
    }).length;
    const got = enumerate(buildProblem(rows, cols, cons), { limit: 1e9 }).count;
    assert.equal(got, brute, `trial ${trial}`);
  }
});

/* ---------- clue texts ---------- */

test('clue texts: templates exist in en, fr and de and have no leftovers', () => {
  const samples = [
    text('at', 'Lakers', 'B3'), text('notAt', 'Heat', 'E2'), text('lineOf', 'Bulls', { line: 'row', i: 3 }),
    text('corner', 'Magic'), text('touch', 'Knicks', 'Bulls', { en: 'vertically', fr: 'verticalement', de: 'vertikal' }),
    text('touch', 'Knicks', 'Bulls', null), text('above', 'Jazz', 'Kings'), text('sameLine', 'Nets', 'Heat', { en: 'row', fr: 'rangée', de: 'Reihe' }),
    text('alpha', 'C'), text('setIn', { en: 'from the East', fr: "de l'Est", de: 'aus dem Osten' }, { line: 'col', i: 1 }),
    text('setNo', { en: 'from the East', fr: "de l'Est", de: 'aus dem Osten' }, { line: 'row', i: 0 }),
    text('setSame', { en: 'from Spain', fr: "d'Espagne", de: 'aus Spanien' }, { en: 'column', fr: 'colonne', de: 'Spalte' }),
    text('pIn', "Shaquille O'Neal", { line: 'col', i: 2 }), text('pNo', 'Kobe Bryant', { line: 'row', i: 4 }),
    text('pSame', 'Zlatan', { en: 'row', fr: 'rangée', de: 'Reihe' }),
  ];
  for (const c of samples) {
    for (const lang of ['en', 'fr', 'de']) {
      assert.equal(typeof c[lang], 'string');
      assert.ok(c[lang].length > 5, `${lang}: ${c[lang]}`);
      assert.doesNotMatch(c[lang], /undefined|null|\{|\}|\[object/, c[lang]);
    }
  }
  assert.equal(samples[1].fr, "Heat n'est pas en E2");
  assert.equal(samples[9].de, 'Alle Teams aus dem Osten stehen in Spalte 2');
});

/* ---------- generator ---------- */

function gen(sport, seedKey, rows, cols, n) {
  const teams = fixtureTeams(sport);
  const rng = mulberry32(hashString(seedKey));
  const pool = assignNicks(shuffle(rng, teams).slice(0, rows * cols).map(entityFromTeam));
  return generatePuzzle({ id: `t-${seedKey}`, pool, players: fixturePlayers(sport), rows, cols, rng });
}

test('generator: NBA fixture puzzles have exactly one solution, equal to the layout', () => {
  for (const key of ['a', 'b', 'c']) {
    const res = gen('nba', `nba:${key}`, 3, 4, 12);
    assert.ok(res, `no puzzle for ${key}`);
    const { puzzle, cons } = res;
    const fin = enumerate(buildProblem(puzzle.rows, puzzle.cols, cons), { limit: 2, keep: true });
    assert.equal(fin.count, 1);
    const ids = puzzle.cells;
    assert.equal(new Set(ids).size, ids.length);
    const clued = Object.keys(puzzle.clues).length;
    assert.ok(clued >= 6 && clued <= 12, `clue count ${clued}`);
    for (const id of Object.keys(puzzle.clues)) assert.ok(ids.includes(id), 'clue on a tile of the grid');
  }
});

test('generator: football fixture (15 clubs, 3x5) works too', () => {
  const res = gen('football', 'football:a', 3, 5, 15);
  assert.ok(res);
  assert.equal(enumerate(buildProblem(3, 5, res.cons), { limit: 2 }).count, 1);
});

test('generator: deterministic for the same seed', () => {
  const a = gen('nba', 'same', 3, 4, 12);
  const b = gen('nba', 'same', 3, 4, 12);
  assert.deepEqual(a.puzzle, b.puzzle);
  const c = gen('nba', 'other', 3, 4, 12);
  assert.notDeepEqual(a.puzzle.cells, c.puzzle.cells);
});

test('generator: every clue text is trilingual', () => {
  const res = gen('nba', 'lang', 3, 4, 12);
  for (const c of Object.values(res.puzzle.clues)) {
    for (const lang of ['en', 'fr', 'de']) assert.ok(c[lang] && c[lang].length > 0);
  }
});

test('entities: nicks are unique, editions read as "City year"', () => {
  const ents = assignNicks([
    { id: 'a', name: 'Paris 1900', nick: 'Paris', city: 'Paris', year: 1900 },
    { id: 'b', name: 'Paris 2024', nick: 'Paris', city: 'Paris', year: 2024 },
  ]);
  assert.notEqual(ents[0].nick, ents[1].nick);
  const e = entityFromEdition({ id: '2008-summer', year: 2008, season: 'summer', city: 'Beijing', country: 'cn' });
  assert.equal(e.name, 'Beijing 2008');
  assert.equal(e.group, 'as');
});

/* ---------- game state ---------- */

test('logic state: place, swap, send back, check, hint, win', () => {
  const puzzle = { id: 'p', rows: 2, cols: 2, cells: ['A', 'B', 'C', 'D'], clues: {} };
  let s = logic.createState(puzzle, ['D', 'C', 'B', 'A']);
  s = logic.placeTile(s, 'D', 0);
  assert.deepEqual(s.cells, ['D', null, null, null]);
  assert.deepEqual(s.tray, ['C', 'B', 'A']);
  s = logic.placeTile(s, 'C', 0); // occupant goes back to the tray
  assert.deepEqual(s.cells, ['C', null, null, null]);
  assert.ok(s.tray.includes('D'));
  s = logic.moveTile(s, 0, 1); // move to an empty cell
  assert.deepEqual(s.cells, [null, 'C', null, null]);
  s = logic.placeTile(s, 'A', 1); // swap: C goes nowhere (A from tray), C back to tray
  assert.equal(s.cells[1], 'A');
  s = logic.returnTile(s, 1);
  assert.equal(s.cells[1], null);
  const c1 = logic.check(s, puzzle);
  assert.equal(c1.state.checks, 1);
  assert.equal(c1.correct, 0);
  s = logic.applyHint(s, puzzle);
  assert.equal(s.cells[0], 'A');
  assert.equal(s.locked[0], true);
  assert.equal(s.hints, 1);
  s = logic.placeTile(s, 'B', 0); // locked: no change
  assert.equal(s.cells[0], 'A');
  s = logic.placeTile(s, 'B', 1);
  s = logic.placeTile(s, 'C', 2);
  s = logic.placeTile(s, 'D', 3);
  assert.ok(logic.isSolved(s, puzzle));
  assert.equal(logic.rankedSeconds({ ...s, elapsed: 90000 }), 90 + 60);
  assert.equal(logic.fmtTime(754), '12:34');
  assert.equal(logic.shareText({ sportName: 'NBA', weekKey: '2026-W51', seconds: 754, checks: 2, hints: 0 }),
    'Daily Games · Logic grid NBA 2026-W51 ✅ in 12:34 · 2 checks · 0 hints');
});

test('logic state: reveal shows the solution and locks everything', () => {
  const puzzle = { id: 'p', rows: 1, cols: 2, cells: ['A', 'B'], clues: {} };
  const s = logic.reveal(logic.createState(puzzle), puzzle);
  assert.deepEqual(s.cells, ['A', 'B']);
  assert.deepEqual(s.locked, [true, true]);
  assert.equal(s.status, 'gaveup');
});

/* ---------- generated JSON ---------- */

const SPORT_TEAMS = { nba: 'nba', football: 'football' };

function validatePuzzles(puzzles, knownIds, label) {
  assert.ok(Array.isArray(puzzles) && puzzles.length >= 1, `${label}: array`);
  const ids = new Set();
  for (const p of puzzles) {
    assert.ok(!ids.has(p.id), `${label}: duplicate id ${p.id}`);
    ids.add(p.id);
    assert.equal(p.cells.length, p.rows * p.cols, `${p.id}: size`);
    assert.equal(new Set(p.cells).size, p.cells.length, `${p.id}: a tile used twice`);
    for (const id of p.cells) assert.ok(knownIds.has(id), `${p.id}: unknown id ${id}`);
    const keys = Object.keys(p.clues);
    assert.ok(keys.length <= p.cells.length, `${p.id}: too many clues`);
    for (const id of keys) {
      assert.ok(p.cells.includes(id), `${p.id}: clue on ${id} which is not in the grid`);
      for (const lang of ['en', 'fr', 'de']) assert.ok(p.clues[id][lang], `${p.id}: ${id} has no ${lang} clue`);
    }
  }
}

for (const sport of ['nba', 'football']) {
  test(`fixtures: puzzles/logic-grid/fixtures/${sport}.json is valid`, () => {
    const file = join(ROOT, `puzzles/logic-grid/fixtures/${sport}.json`);
    if (!existsSync(file)) { assert.fail('run node scripts/puzzles/logic-grid.js --data tests/fixtures'); }
    const puzzles = readJSON(`puzzles/logic-grid/fixtures/${sport}.json`);
    assert.ok(puzzles.length >= 60, `${puzzles.length} puzzles`);
    validatePuzzles(puzzles, new Set(fixtureTeams(sport).map((t) => t.id)), `fixtures/${sport}`);
  });
}

for (const sport of ['nba', 'football', 'olympics', 'lol']) {
  test(`real data: puzzles/logic-grid/${sport}.json is valid when both exist`, (t) => {
    const file = join(ROOT, `puzzles/logic-grid/${sport}.json`);
    const dataFile = join(ROOT, `data/${sport}/teams.json`);
    const editions = join(ROOT, 'data/olympics/editions.json');
    if (!existsSync(file)) return t.skip('no real puzzles yet');
    const ids = new Set();
    if (sport === 'olympics') {
      if (!existsSync(editions)) return t.skip('no editions');
      for (const e of readJSON('data/olympics/editions.json')) ids.add(e.id);
    } else {
      if (!existsSync(dataFile)) return t.skip('no teams');
      for (const tm of readJSON(`data/${sport}/teams.json`)) ids.add(tm.id);
    }
    const puzzles = readJSON(`puzzles/logic-grid/${sport}.json`);
    assert.ok(puzzles.length >= 60, `${puzzles.length} puzzles`);
    validatePuzzles(puzzles, ids, sport);
  });
}

test('pick: the weekly puzzle index is stable for a given week key', () => {
  const puzzles = readJSON('puzzles/logic-grid/fixtures/nba.json');
  const a = pick(mulberry32(hashString('2026-W51:logic-grid:nba')), puzzles).id;
  const b = pick(mulberry32(hashString('2026-W51:logic-grid:nba')), puzzles).id;
  assert.equal(a, b);
});
