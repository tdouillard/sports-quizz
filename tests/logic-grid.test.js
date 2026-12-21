// node --test tests/  (logic grid: solver, deduction, generator with its chain, clue texts, game state, generated JSON)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const G = pathToFileURL(join(ROOT, 'src/games/logic-grid')).href + '/';
const { buildProblem, enumerate, countSolutions, deduce } = await import(G + 'solver.js');
const { generatePuzzle, replayChain } = await import(G + 'generate.js');
const { entityFromTeam, entityFromEdition, assignNicks, text, displayName } = await import(G + 'clues.js');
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

test('deduce: a revealed cell and an allow-list pin the other team; a clash is a contradiction', () => {
  const p = buildProblem(2, 2, [{ type: 'un', t: 1, allow: new Uint8Array([0, 1, 0, 0]) }]);
  const r = deduce(p, new Map([[0, 0]]));
  assert.equal(r.pins.get(1), 1);
  assert.equal(r.pins.size, 1);
  assert.equal(deduce(p, new Map([[0, 1]])), null, 'team 0 takes the only cell team 1 may use');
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

function gen(sport, seedKey, rows, cols) {
  const teams = fixtureTeams(sport);
  const rng = mulberry32(hashString(seedKey));
  const pool = assignNicks(shuffle(rng, teams).slice(0, rows * cols).map(entityFromTeam));
  return generatePuzzle({ id: `t-${seedKey}`, pool, players: fixturePlayers(sport), rows, cols, rng });
}

test('generator: NBA fixture puzzles have one solution (the layout) and a deduction chain reaching every cell', () => {
  for (const key of ['a', 'b', 'c']) {
    const res = gen('nba', `nba:${key}`, 3, 4);
    assert.ok(res, `no puzzle for ${key}`);
    const { puzzle, cons, chain } = res;
    const fin = enumerate(buildProblem(puzzle.rows, puzzle.cols, cons), { limit: 2, keep: true });
    assert.equal(fin.count, 1);
    assert.ok(replayChain(chain), `chain of ${key} does not reach every cell`);
    const ids = puzzle.cells;
    assert.equal(new Set(ids).size, ids.length);
    const startHints = puzzle.clues[ids[puzzle.start]] ?? [];
    assert.ok(startHints.length >= 2 && startHints.length <= 3, 'the start team carries 2 or 3 hints');
    for (const id of Object.keys(puzzle.clues)) {
      assert.ok(ids.includes(id), 'clue on a tile of the grid');
      assert.ok(puzzle.clues[id].length >= 1 && puzzle.clues[id].length <= 3, 'at most 3 hints per team');
      for (const h of puzzle.clues[id]) assert.ok(h.cells.every((c) => c >= 0 && c < ids.length));
    }
  }
});

test('generator: few hints per grid (relational clues only); direct pins are rare', () => {
  let total = 0, pins = 0;
  for (const key of ['a', 'b', 'c', 'd']) {
    const res = gen('nba', `nba:${key}`, 3, 4);
    total += res.stats.clues;
    pins += res.stats.kinds.at ?? 0;
  }
  assert.ok(total / 4 <= 20, `hints per grid ${total / 4}`);
  assert.ok(pins / total <= 0.1, `direct pins ${pins}/${total}`);
});

test('generator: football fixture (3x4 of 15 clubs) gives a chain too', () => {
  const res = gen('football', 'football:a', 3, 4);
  assert.ok(res);
  assert.equal(enumerate(buildProblem(3, 4, res.cons), { limit: 2 }).count, 1);
  assert.ok(replayChain(res.chain));
});

test('generator: deterministic for the same seed', () => {
  const a = gen('nba', 'same', 3, 4);
  const b = gen('nba', 'same', 3, 4);
  assert.deepEqual(a.puzzle, b.puzzle);
  const c = gen('nba', 'other', 3, 4);
  assert.notDeepEqual(a.puzzle.cells, c.puzzle.cells);
});

test('generator: every clue text is trilingual', () => {
  const res = gen('nba', 'lang', 3, 4);
  for (const list of Object.values(res.puzzle.clues)) {
    for (const c of list) for (const lang of ['en', 'fr', 'de']) assert.ok(c[lang] && c[lang].length > 0);
  }
});

test('display names: club suffixes and prefixes are dropped ("Brentford F.C." → "Brentford")', () => {
  assert.equal(displayName('Brentford F.C.'), 'Brentford');
  assert.equal(displayName('AFC Bournemouth'), 'Bournemouth');
  assert.equal(displayName('Atlético Madrid'), 'Atlético Madrid');
  assert.equal(displayName('Arsenal'), 'Arsenal');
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

test('logic state: start cell is open; guesses reveal or count mistakes; help; hints validate', () => {
  const puzzle = {
    id: 'p', rows: 2, cols: 2, start: 0, cells: ['A', 'B', 'C', 'D'],
    clues: {
      A: [{ en: 'a', fr: 'a', de: 'a', cells: [1] }],
      C: [{ en: 'c1', fr: 'c', de: 'c', cells: [1, 3] }, { en: 'c2', fr: 'c', de: 'c', cells: [3] }],
    },
  };
  let s = logic.createState(puzzle);
  assert.deepEqual(s.revealed, [true, false, false, false]);
  let hints = logic.hintsOf(s, puzzle);
  assert.equal(hints.length, 1);
  assert.equal(hints[0].validated, false);

  let g = logic.guess(s, puzzle, 1, 'C');
  assert.equal(g.correct, false);
  assert.equal(g.state.mistakes, 1);
  assert.deepEqual(g.state.revealed, s.revealed, 'a wrong guess keeps the cell locked');

  g = logic.guess(g.state, puzzle, 1, 'B');
  assert.equal(g.correct, true);
  s = g.state;
  assert.deepEqual(s.order, [0, 1]);
  hints = logic.hintsOf(s, puzzle);
  assert.equal(hints[0].validated, true, 'its only cell is found');
  assert.equal(logic.guess(s, puzzle, 1, 'B').state, s, 'a revealed cell cannot be guessed again');

  s = logic.revealCell(s); // cell 2 = C: two hints, the set clue on cell 3 is still open
  assert.equal(s.helps, 1);
  assert.equal(s.revealed[2], true);
  hints = logic.hintsOf(s, puzzle);
  assert.deepEqual(hints.map((h) => [h.cell, h.index, h.validated]), [[2, 0, false], [2, 1, false], [0, 0, true]],
    'open hints first, validated last');

  assert.deepEqual(hints[0].marks, [1], 'only the found referenced cell is highlighted');
  assert.deepEqual(hints[1].marks, [], 'a hidden referenced cell is not highlighted');

  s = logic.revealCell(s); // cell 3 found: both C hints validate
  assert.deepEqual(logic.hintsOf(s, puzzle).find((h) => h.cell === 2 && h.index === 0).marks.sort(), [1, 3], 'found referenced cells are highlighted');
  assert.deepEqual(logic.hintsOf(s, puzzle).map((h) => h.validated), [true, true, true]);
  assert.equal(logic.revealCell(s), null, 'nothing left to reveal');
  assert.equal(logic.isSolved(s), true);
});

test('logic state: give up reveals everything; time and share text', () => {
  const puzzle = { id: 'p', rows: 1, cols: 2, start: 0, cells: ['A', 'B'], clues: {} };
  const s = logic.giveUp(logic.createState(puzzle));
  assert.deepEqual(s.revealed, [true, true]);
  assert.equal(s.status, 'gaveup');
  assert.equal(logic.rankedSeconds({ ...s, elapsed: 90000, helps: 1 }), 90 + 60);
  assert.equal(logic.fmtTime(754), '12:34');
  assert.equal(logic.shareText({ sportName: 'NBA', dateKey: '2026-12-21', seconds: 754, mistakes: 2, helps: 1 }),
    'Daily Games · Logic grid NBA 2026-12-21 ✅ in 12:34 · 2 mistakes · 1 help');
});

test('logic state: saved progress is used only in the current format and for the same puzzle', () => {
  const puzzle = { id: 'p', rows: 1, cols: 2, start: 1, cells: ['A', 'B'], clues: {} };
  const good = logic.createState(puzzle);
  assert.equal(logic.restoreState(good, puzzle), good);
  assert.equal(logic.restoreState({ puzzleId: 'p', cells: [null, 'B'], locked: [false, false], tray: ['A'] }, puzzle), null, 'old format');
  assert.equal(logic.restoreState({ ...good, puzzleId: 'other' }, puzzle), null, 'other puzzle');
  assert.equal(logic.restoreState(null, puzzle), null);
});

/* ---------- generated JSON ---------- */

function validatePuzzles(puzzles, knownIds, label) {
  assert.ok(Array.isArray(puzzles) && puzzles.length >= 1, `${label}: array`);
  const ids = new Set();
  for (const p of puzzles) {
    assert.ok(!ids.has(p.id), `${label}: duplicate id ${p.id}`);
    ids.add(p.id);
    const N = p.rows * p.cols;
    assert.equal(p.cells.length, N, `${p.id}: size`);
    assert.equal(new Set(p.cells).size, N, `${p.id}: a tile used twice`);
    for (const id of p.cells) assert.ok(knownIds.has(id), `${p.id}: unknown team id ${id}`);
    for (const id of p.cells) assert.equal(typeof p.nicks?.[id], 'string', `${p.id}: no display name for ${id}`);
    assert.ok(Number.isInteger(p.start) && p.start >= 0 && p.start < N, `${p.id}: start cell`);
    const keys = Object.keys(p.clues);
    assert.ok(keys.length <= N, `${p.id}: too many clued teams`);
    assert.ok(p.clues[p.cells[p.start]]?.length >= 2, `${p.id}: the start team carries 2 or 3 hints`);
    for (const id of keys) {
      assert.ok(p.cells.includes(id), `${p.id}: clue on ${id} which is not in the grid`);
      const list = p.clues[id];
      assert.ok(Array.isArray(list) && list.length >= 1 && list.length <= 3, `${p.id}: ${id} has 1 to 3 hints`);
      for (const c of list) {
        for (const lang of ['en', 'fr', 'de']) assert.ok(c[lang], `${p.id}: ${id} has no ${lang} clue`);
        assert.ok(Array.isArray(c.cells) && c.cells.length > 0, `${p.id}: ${id} refers to no cell`);
        assert.ok(c.cells.every((i) => Number.isInteger(i) && i >= 0 && i < N), `${p.id}: ${id} refers outside the grid`);
        assert.ok(Array.isArray(c.marks) && c.marks.every((i) => Number.isInteger(i) && i >= 0 && i < N), `${p.id}: ${id} marks`);
        // a relation between two teams names no cell: highlighting one would give the hidden team's place away
        if (/ is (touching|above) /.test(c.en)) assert.deepEqual(c.marks, [], `${p.id}: "${c.en}" highlights a cell`);
      }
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

/* Every team id of a real puzzle must exist in the sport's data (teams.json; editions.json for the Olympics). */
for (const sport of ['nba', 'football', 'olympics', 'lol']) {
  test(`real data: puzzles/logic-grid/${sport}.json is valid and only uses known ids`, (t) => {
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
