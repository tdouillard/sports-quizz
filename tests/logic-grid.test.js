// node --test tests/  (logic grid: solver, deduction, generator with its chain, clue texts, game state, generated JSON)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const G = pathToFileURL(join(ROOT, 'src/games/logic-grid')).href + '/';
const { buildProblem, enumerate, countSolutions, deduce } = await import(G + 'solver.js');
const { generatePuzzle, replayChain, peakOpen, MAX_OPEN, MAX_HINTS } = await import(G + 'generate.js');
const {
  entityFromTeam, entityFromEdition, assignNicks, text, displayName, colourFamily, buildSets, makeCandidates,
} = await import(G + 'clues.js');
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

const EAST = { en: 'from the East', fr: "de l'Est", de: 'aus dem Osten' };
const WEST = { en: 'from the West', fr: "de l'Ouest", de: 'aus dem Westen' };
const TEXAS = { en: 'based in Texas', fr: 'basées au Texas', de: 'mit Sitz in Texas' };
const NEAR_CELTICS = { en: 'below the Celtics', fr: 'sous les Celtics', de: 'unter Celtics' };
const NEAR_LAKERS = { en: 'below the Lakers', fr: 'sous Lakers', de: 'unter Lakers' };
const OLDEST = { en: 'The oldest team of the grid', fr: "L'équipe la plus ancienne de la grille", de: 'Das älteste Team im Gitter' };
const ROW = { en: 'row', fr: 'rangée', de: 'Reihe' };

test('clue texts: templates exist in en, fr and de and have no leftovers', () => {
  const samples = [
    text('lineOf', 'Bulls', { line: 'row', i: 3 }), text('corner', 'Magic'), text('above', 'Jazz', 'Kings'),
    text('sameLine', 'Nets', 'Heat', ROW),
    text('setIn', EAST, { line: 'col', i: 1 }), text('setNo', EAST, { line: 'row', i: 0 }),
    text('setSame', { en: 'from Spain', fr: "d'Espagne", de: 'aus Spanien' }, { en: 'column', fr: 'colonne', de: 'Spalte' }),
    text('pIn', "Shaquille O'Neal", { line: 'col', i: 2 }), text('pNo', 'Kobe Bryant', { line: 'row', i: 4 }),
    text('pSame', 'Zlatan', ROW),
    text('cellAttr', 'B3', TEXAS), text('cellPlayer', "Shaquille O'Neal", 'B3'),
    text('nearAttr', NEAR_CELTICS, WEST), text('nearPlayer', 'Kobe Bryant', NEAR_LAKERS),
    text('lineOf', OLDEST, { line: 'col', i: 1 }), text('corner', OLDEST),
  ];
  for (const c of samples) {
    for (const lang of ['en', 'fr', 'de']) {
      assert.equal(typeof c[lang], 'string');
      assert.ok(c[lang].length > 5, `${lang}: ${c[lang]}`);
      assert.doesNotMatch(c[lang], /undefined|null|\{|\}|\[object/, c[lang]);
    }
  }
  assert.equal(samples[0].en, 'Bulls is in row D');
  assert.equal(samples[5].fr, "Aucune équipe de l'Est n'est dans la rangée A", 'set clue (fr)');
  assert.equal(samples[10].en, 'The team in B3 is one of the teams based in Texas');
  assert.equal(samples[10].fr, "L'équipe en B3 fait partie des équipes basées au Texas");
  assert.equal(samples[11].en, "Shaquille O'Neal played for the team in B3");
  assert.equal(samples[12].de, 'Das Team unter Celtics gehört zu den Teams aus dem Westen');
  assert.equal(samples[13].en, 'Kobe Bryant played for the team below the Lakers');
  assert.equal(samples[13].fr, "Kobe Bryant a joué pour l'équipe sous Lakers");
  assert.equal(samples[14].en, 'The oldest team of the grid is in column 2');
  assert.equal(samples[14].de, 'Das älteste Team im Gitter steht in Spalte 2');
  assert.equal(samples[15].en, 'The oldest team of the grid is in a corner');
});

test('clue texts: no touching or direct-pin wording is left', () => {
  const all = [text('above', 'Jazz', 'Kings'), text('cellAttr', 'B3', TEXAS), text('nearAttr', NEAR_CELTICS, WEST)];
  for (const c of all) for (const lang of ['en', 'fr', 'de']) assert.doesNotMatch(c[lang], /touch|grenzt|touche/);
});

test('lineOf clues: cells = exactly the named team\'s cell; marks = the line it names', () => {
  const teams = fixtureTeams('nba');
  const rng = mulberry32(hashString('lineof'));
  const pool = assignNicks(shuffle(rng, teams).slice(0, 12).map((t) => entityFromTeam(t)));
  const cellOf = Array.from({ length: 12 }, (_, i) => i);
  const cands = makeCandidates({ rows: 3, cols: 4, ents: pool, sets: buildSets(pool, [], 3, 4), cellOf });
  const lines = cands.filter((c) => c.kind === 'lineOf');
  assert.ok(lines.length > 0);
  for (const c of lines) {
    const named = c.cons[0].t;
    assert.deepEqual(c.refs, [cellOf[named]], 'only the named team is referred to');
    assert.ok(c.marks.includes(cellOf[named]), 'the highlighted line holds the team');
    assert.ok(c.marks.length === 3 || c.marks.length === 4, 'a whole row (4 cells) or column (3 cells)');
  }
});

test('article: NBA nicks take "The/the" and "are" for plural nicks; the player flag marks player sets only', () => {
  const teams = fixtureTeams('nba');
  const rng = mulberry32(hashString('article'));
  const pool = assignNicks(shuffle(rng, teams).slice(0, 12).map((t) => entityFromTeam(t, { article: true })));
  const cellOf = shuffle(rng, Array.from({ length: 12 }, (_, i) => i));
  const players = fixturePlayers('nba');
  const cands = makeCandidates({ rows: 3, cols: 4, ents: pool, sets: buildSets(pool, players, 3, 4), cellOf });
  const lo = cands.filter((c) => c.kind === 'lineOf');
  assert.ok(lo.length > 0);
  for (const c of lo) {
    const named = pool[c.cons[0].t].nick;
    const verb = /s$/.test(named) ? 'are' : 'is';
    assert.ok(c.text.en.startsWith(`The ${named} ${verb} in `), c.text.en);
    assert.ok(c.text.fr.includes(named) && c.text.de.includes(named));
  }
  const sameLine = cands.find((c) => c.kind === 'sameLine');
  if (sameLine) assert.match(sameLine.text.en, /^The .* and the .* are in the same /, sameLine.text.en);
  const bare = makeCandidates({ rows: 3, cols: 4, ents: pool.map((e) => ({ ...e, article: false })), sets: buildSets(pool, players, 3, 4), cellOf });
  for (const c of bare.filter((x) => x.kind === 'lineOf')) assert.doesNotMatch(c.text.en, /^The /);
  for (const c of cands) assert.equal(c.player, (c.set ?? '').startsWith('player:'), c.key);
});

test('candidates: cell and neighbour clues refer to the cell they name; superlatives are unique', () => {
  const teams = fixtureTeams('nba');
  const rng = mulberry32(hashString('cells'));
  const pool = assignNicks(shuffle(rng, teams).slice(0, 12).map((t) => entityFromTeam(t)));
  const sets = buildSets(pool, [], 3, 4);
  const cellOf = shuffle(rng, Array.from({ length: 12 }, (_, i) => i));
  const cands = makeCandidates({ rows: 3, cols: 4, ents: pool, sets, cellOf });
  const teamAt = new Array(12);
  cellOf.forEach((c, t) => { teamAt[c] = t; });
  const cell = cands.filter((c) => c.kind === 'cellAttr');
  assert.ok(cell.length > 0);
  for (const c of cell) {
    assert.equal(c.refs.length, 1);
    assert.deepEqual(c.marks, c.refs);
    const set = sets.find((s) => s.key === c.set);
    assert.ok(set.members.includes(teamAt[c.refs[0]]), 'the team in that cell is in the set');
  }
  const near = cands.filter((c) => c.kind === 'nearAttr');
  for (const c of near) {
    const x = cellOf[c.subj];
    const n = c.refs[0];
    const adjacent = Math.abs(Math.floor(n / 4) - Math.floor(x / 4)) + Math.abs((n % 4) - (x % 4));
    assert.equal(adjacent, 1, 'the named cell touches the subject');
  }
  for (const c of cands.filter((x) => x.kind === 'super')) {
    assert.equal(c.subj, -1);
    assert.equal(c.refs.length, 1);
  }
});

test('entities: colour family from the kit colour; titles and relocation', () => {
  assert.equal(colourFamily('#1D1160'), 'purple');
  assert.equal(colourFamily('#0C2340'), 'blue');
  assert.equal(colourFamily('#98002E'), 'red');
  assert.equal(colourFamily('#860038'), 'red');
  assert.equal(colourFamily('#C4CED4'), 'silver');
  assert.equal(colourFamily('#000000'), 'black');
  assert.equal(colourFamily('#FF8C00'), 'orange');
  assert.equal(colourFamily('#FFD700'), 'yellow');
  assert.equal(colourFamily('#00A651'), 'green');
  assert.equal(colourFamily(undefined), null);
  const moved = entityFromTeam({ id: 'x', name: 'X', colours: ['#1D1160'], lat: 1, lng: 2, history: [{ name: 'Y' }] }, { titles: 3 });
  assert.equal(moved.colour, 'purple');
  assert.equal(moved.titles, 3);
  assert.equal(moved.relocated, true);
  assert.equal(moved.lat, 1);
  const still = entityFromTeam({ id: 'y', name: 'Y', history: [] });
  assert.equal(still.relocated, false);
  assert.equal(still.titles, null);
  assert.equal(entityFromEdition({ id: '1900-summer', year: 1900, season: 'summer', city: 'Paris', country: 'fr' }).colour, null);
});

test('sets: 2 ≤ size < N, and only sets that fit a line are flagged line', () => {
  const teams = fixtureTeams('nba');
  const pool = assignNicks(shuffle(mulberry32(hashString('sets')), teams).slice(0, 12).map((t) => entityFromTeam(t)));
  const sets = buildSets(pool, fixturePlayers('nba'), 3, 4);
  assert.ok(sets.length > 0);
  for (const s of sets) {
    assert.ok(s.members.length >= 2 && s.members.length < 12, s.key);
    assert.equal(s.line, s.complete && s.members.length <= 4, s.key);
  }
  assert.ok(sets.some((s) => !s.line), 'some sets are too big for a line but still usable for cell clues');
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

test('generator: few hints per grid, and no direct pin in any text', () => {
  let total = 0;
  for (const key of ['a', 'b', 'c', 'd']) {
    const res = gen('nba', `nba:${key}`, 3, 4);
    total += res.stats.clues;
    for (const list of Object.values(res.puzzle.clues)) {
      for (const c of list) assert.doesNotMatch(c.en, /is in [A-Z]\d\b|touching/, c.en);
    }
  }
  assert.ok(total / 4 <= 24, `hints per grid ${total / 4}`);
});

test('generator: every hint pins nothing alone with what the player knows when it shows', () => {
  for (const key of ['a', 'b']) {
    const res = gen('nba', `alone:${key}`, 3, 4);
    assert.ok(res, `no puzzle for ${key}`);
    assert.ok(res.timeline.length > 0);
    for (const h of res.timeline) {
      const r = deduce(buildProblem(3, 4, h.cons), h.known);
      assert.ok(r, `${h.kind}: contradicts what the player knows`);
      assert.equal(r.pins.size, 0, `${h.kind} pins a cell alone`);
      assert.ok(h.refs.length >= 1, 'a hint refers to at least one cell');
    }
  }
});

test('generator: at most MAX_OPEN hints open at once, replayed along the chain; at most MAX_HINTS per team', () => {
  for (const key of ['a', 'b', 'c']) {
    const res = gen('nba', `open:${key}`, 3, 4);
    assert.ok(res.stats.maxOpen <= MAX_OPEN, `maxOpen ${res.stats.maxOpen}`);
    assert.ok(peakOpen(res.chain) <= MAX_OPEN, `peak open ${peakOpen(res.chain)}`);
    for (const list of Object.values(res.puzzle.clues)) assert.ok(list.length <= MAX_HINTS);
    const { start } = res.chain;
    assert.ok(res.puzzle.clues[res.puzzle.cells[start.cell]].length >= 2, 'the start team carries 2 or 3 hints');
  }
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
    const startHints = p.clues[p.cells[p.start]]?.length ?? 0;
    assert.ok(startHints >= 2 && startHints <= 3, `${p.id}: the start team carries 2 or 3 hints (${startHints})`);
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
        if (/ is above /.test(c.en)) assert.deepEqual(c.marks, [], `${p.id}: "${c.en}" highlights a cell`);
        // no direct pin ("X is in B3"): a hint must not give a cell away by itself
        assert.doesNotMatch(c.en, /is in [A-Z]\d\b|touching/, `${p.id}: "${c.en}" pins a cell`);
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

test('roster: teams are grouped by conference then division (NBA), league (football), continent then country (Olympics)', async () => {
  const { rosterGroups } = await import(G + 'roster.js');
  const nba = rosterGroups([
    { id: 'a', nick: 'Lakers', group: 'west', division: 'pacific' },
    { id: 'b', nick: 'Celtics', group: 'east', division: 'atlantic' },
    { id: 'c', nick: 'Heat', group: 'east', division: 'southeast' },
    { id: 'd', nick: 'Knicks', group: 'east', division: 'atlantic' },
  ]);
  assert.deepEqual(nba.map((g) => g.label.en), ['Eastern Conference', 'Western Conference']);
  assert.deepEqual(nba[0].subs.map((s) => [s.label.en, s.items.map((r) => r.nick)]), [['Atlantic', ['Celtics', 'Knicks']], ['Southeast', ['Heat']]]);
  assert.equal(nba[0].label.fr, 'Conférence Est');
  const foot = rosterGroups([{ id: 'x', nick: 'Arsenal', league: 'eng' }, { id: 'y', nick: 'Lyon', league: 'fra' }]);
  assert.deepEqual(foot.map((g) => [g.label.en, g.subs[0].label]), [['Premier League (England)', null], ['Ligue 1 (France)', null]]);
  const oly = rosterGroups([{ id: 'p', nick: 'Paris 2024', country: 'fr', season: 'summer' }, { id: 't', nick: 'Tokyo 2020', country: 'jp', season: 'summer' }]);
  assert.deepEqual(oly.map((g) => [g.label.en, g.subs[0].label.en]), [['Europe', 'France'], ['Asia', 'Japan']]);
});

test('real data: every NBA grid is 6 x 5 and holds all 30 active teams', (t) => {
  const file = join(ROOT, 'puzzles/logic-grid/nba.json');
  if (!existsSync(file) || !existsSync(join(ROOT, 'data/nba/teams.json'))) return t.skip('no real NBA data');
  const active = readJSON('data/nba/teams.json').filter((tm) => tm.active !== false).map((tm) => tm.id).sort();
  for (const p of readJSON('puzzles/logic-grid/nba.json')) {
    assert.deepEqual([p.rows, p.cols], [6, 5], `${p.id}: shape`);
    assert.deepEqual(p.cells.slice().sort(), active, `${p.id}: not every NBA team`);
  }
});

/* ---------- timer ---------- */

test('tickDelta: counts visible time, nothing while hidden, at most 2 s per tick', () => {
  assert.equal(logic.MAX_TICK_MS, 2000);
  assert.equal(logic.tickDelta({ now: 1000, last: 0, visible: true }), 1000);
  assert.equal(logic.tickDelta({ now: 1000, last: 0, visible: false }), 0, 'hidden: nothing');
  assert.equal(logic.tickDelta({ now: 3_600_000, last: 0, visible: true }), 2000, 'a sleep without a visibility event is capped');
  assert.equal(logic.tickDelta({ now: 10, last: 10, visible: true }), 0);
  assert.equal(logic.tickDelta({ now: 5, last: 10, visible: true }), 0, 'a clock going backwards adds nothing');
  assert.equal(logic.tickDelta({ now: NaN, last: 10, visible: true }), 0);
});

test('timer: an hour asleep in the middle of a game adds only the visible seconds', () => {
  // mirrors main.js: a 1 s tick, a hide (count up to now, then last = now), a show (last = now)
  let elapsed = 0, last = 0, visible = true;
  const tick = (now) => { elapsed += logic.tickDelta({ now, last, visible }); last = now; };
  for (let t = 1000; t <= 5000; t += 1000) tick(t); // 5 visible seconds
  elapsed += logic.tickDelta({ now: 5500, last, visible: true }); // hidden at 5.5 s: the visible half second counts
  last = 5500; visible = false;
  for (let t = 6500; t <= 3_605_500; t += 60_000) tick(t); // a hidden tab ticks about once a minute: nothing counts
  visible = true; last = 3_605_500; // shown again: the clock restarts from now
  tick(3_606_500);
  assert.equal(elapsed, 5000 + 500 + 1000, 'the hour asleep is not counted');
});

test('timer: a sleep with no visibility event is still capped at one tick', () => {
  let elapsed = 0, last = 0;
  for (let t = 1000; t <= 5000; t += 1000) { elapsed += logic.tickDelta({ now: t, last, visible: true }); last = t; }
  elapsed += logic.tickDelta({ now: 3_605_000, last, visible: true }); // the page thinks it is visible; the clock jumped
  assert.equal(elapsed, 5000 + 2000);
});

test('pick: the weekly puzzle index is stable for a given week key', () => {
  const puzzles = readJSON('puzzles/logic-grid/fixtures/nba.json');
  const a = pick(mulberry32(hashString('2026-W51:logic-grid:nba')), puzzles).id;
  const b = pick(mulberry32(hashString('2026-W51:logic-grid:nba')), puzzles).id;
  assert.equal(a, b);
});
