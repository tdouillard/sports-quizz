import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mulberry32 } from '../src/engine/seed.js';
import { norm } from '../src/engine/text.js';
import * as L from '../src/games/career-map/logic.js';
import { projectionOf, projectPoint, regionFor, REGIONS } from '../src/games/career-map/projection.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const load = (sport, file) => JSON.parse(readFileSync(join(ROOT, sport, file), 'utf8'));

function dataOf(sport) {
  const teams = load(sport, 'teams.json');
  const players = load(sport, 'players.json');
  return { sport, teams, players, teamById: new Map(teams.map((t) => [t.id, t])) };
}

const football = dataOf('football');
const nba = dataOf('nba');
const byName = (data, name) => data.players.find((p) => p.name === name);
const cities = (stops) => stops.map((s) => s.city);

test('Zidane: Cannes → Bordeaux → Turin → Madrid, Europe region', () => {
  const zidane = byName(football, 'Zinedine Zidane');
  const stops = L.careerStops(zidane, football.teamById);
  assert.deepEqual(cities(stops), ['Cannes', 'Bordeaux', 'Turin', 'Madrid']);
  assert.deepEqual(stops.map((s) => s.from), [1989, 1993, 1997, 2002]);
  assert.deepEqual(stops.map((s) => s.to), [1992, 1996, 2001, 2006]);
  assert.equal(stops[0].team.short, 'CAN');
  assert.equal(regionFor(stops), 'europe');
  assert.equal(L.isEligible(stops, 'football'), true);
});

test('LeBron: returns to Cleveland, ends in Los Angeles (North America)', () => {
  const lebron = byName(nba, 'LeBron James');
  const stops = L.careerStops(lebron, nba.teamById);
  assert.deepEqual(cities(stops), ['Cleveland', 'Miami', 'Cleveland', 'Los Angeles']);
  assert.equal(stops[3].to, null, 'current club has no end year');
  assert.equal(L.yearsOf(stops[3]), '2019–');
  assert.equal(regionFor(stops), 'north-america');
});

test('consecutive stints at the same club merge into one stop', () => {
  const wade = byName(nba, 'Dwyane Wade');
  const stops = L.careerStops(wade, nba.teamById);
  // MIA 2004–2016, CHI 2017, CLE 2018, MIA 2018–2019
  assert.deepEqual(cities(stops), ['Miami', 'Chicago', 'Cleveland', 'Miami']);
  const kobe = L.careerStops(byName(nba, 'Kobe Bryant'), nba.teamById);
  assert.equal(kobe.length, 1, 'a one-club career is one stop');
  assert.equal(L.isEligible(kobe, 'nba'), false);
});

test('NBA relocations use the historic city of the franchise at that time', () => {
  const lakers = nba.teamById.get('nba-lal');
  assert.equal(L.placeOf(lakers, 1950).city, 'Minneapolis');
  assert.equal(L.placeOf(lakers, 1950).name, 'Minneapolis Lakers');
  assert.equal(L.placeOf(lakers, 1990).city, 'Los Angeles');
  assert.equal(L.placeOf(lakers, null).city, 'Los Angeles');
});

test('loans keep their flag on the stop (dashed arrow)', () => {
  const teams = new Map([['a', { id: 'a', name: 'A', short: 'A', city: 'Paris', lat: 48.8, lng: 2.3 }],
    ['b', { id: 'b', name: 'B', short: 'B', city: 'Lyon', lat: 45.8, lng: 4.8 }]]);
  const p = { stints: [{ teamId: 'a', from: 2000, to: 2001 }, { teamId: 'b', from: 2002, to: 2003, loan: true }] };
  const stops = L.careerStops(p, teams);
  assert.equal(stops[1].loan, true);
  assert.equal(stops[0].loan, false);
});

const editions = new Map([
  ['1992-summer', { id: '1992-summer', year: 1992, season: 'summer', city: 'Barcelona', country: 'es', lat: 41.4, lng: 2.2 }],
  ['1996-summer', { id: '1996-summer', year: 1996, season: 'summer', city: 'Atlanta', country: 'us', lat: 33.7, lng: -84.4 }],
  ['2000-summer', { id: '2000-summer', year: 2000, season: 'summer', city: 'Sydney', country: 'au', lat: -33.9, lng: 151.2 }],
]);

test('Olympics: host cities of the medal Games, oldest first, sized by medals', () => {
  const athlete = {
    honours: [
      { kind: 'gold', year: 2000, edition: '2000-summer', event: '400 m' },
      { kind: 'gold', year: 1992, edition: '1992-summer', event: '400 m' },
      { kind: 'silver', year: 1992, edition: '1992-summer', event: '4x400 m' },
      { kind: 'mvp', year: 1992 },
    ],
  };
  const stops = L.olympicStops(athlete, editions);
  assert.deepEqual(cities(stops), ['Barcelona', 'Sydney']);
  assert.deepEqual(stops.map((s) => s.medals), [2, 1]);
  assert.equal(L.isEligible(stops, 'olympics'), true);
  assert.equal(L.isEligible(L.olympicStops({ honours: [{ kind: 'gold', edition: '1992-summer' }] }, editions), 'olympics'), false);
  assert.deepEqual(L.olympicStops(athlete, null), [], 'no editions data, no map');
});

test('answer pool: eligible only, famous first, deterministic per seed', () => {
  const entries = L.candidates(football, 'football');
  const names = entries.map((e) => e.player.name);
  assert.ok(names.includes('Zinedine Zidane'));
  assert.ok(!names.includes('Bixente Lizarazu'), 'two stops only: not eligible');
  const a = L.makePuzzle(football, 'football', mulberry32(42));
  const b = L.makePuzzle(football, 'football', mulberry32(42));
  assert.equal(a.answer.id, b.answer.id, 'same seed, same answer');
  assert.ok(a.answer.fame >= 65, 'famous pool used when it has enough players');
  assert.ok(a.stops.length >= 3);
  assert.equal(a.region, regionFor(a.stops));
});

test('pickAnswer falls back to lower fame when the famous pool is small', () => {
  const entries = [
    { player: { id: 'x', fame: 40 }, stops: [] },
    { player: { id: 'y', fame: 30 }, stops: [] },
  ];
  const pick = L.pickAnswer(mulberry32(1), entries);
  assert.ok(['x', 'y'].includes(pick.player.id));
  assert.equal(L.pickAnswer(mulberry32(1), []), null);
});

test('hints unlock one per wrong guess, in order', () => {
  assert.deepEqual(Object.values(L.hintsRevealed(0)).filter(Boolean).length, 0);
  const two = L.hintsRevealed(2);
  assert.equal(two.years, true);
  assert.equal(two.clubs, true);
  assert.equal(two.nationality, false);
  assert.equal(L.hintsRevealed(5).initials, true);
  assert.equal(L.HINTS.length, 5);
});

test('initials, outcome, score and share text', () => {
  assert.equal(L.initialsOf('Zinedine Zidane'), 'Z. Z.');
  assert.equal(L.initialsOf('Kylian Mbappé'), 'K. M.');
  const won = [{ id: 'a', hit: false }, { id: 'b', hit: false }, { id: 'c', hit: true }];
  assert.deepEqual(L.outcome(won), { won: true, done: true });
  assert.deepEqual(L.outcome([{ hit: false }]), { won: false, done: false });
  assert.deepEqual(L.outcome(Array(6).fill({ hit: false })), { won: false, done: true });
  assert.equal(L.wrongCount(won), 2);
  assert.deepEqual(L.scoreOf({ won: true, guessesUsed: 3 }), { score: 3, numeric: 3 });
  assert.deepEqual(L.scoreOf({ won: false }), { score: 'X' });
  assert.equal(L.shareText({ sport: 'Football', puzzleNo: 12, won: true, guessesUsed: 3 }),
    'Daily Games · Career map Football #12 3/6\n🗺️ ⬛⬛🟩');
  assert.equal(L.shareText({ sport: 'NBA', puzzleNo: 2, won: false }),
    'Daily Games · Career map NBA #2 X/6\n🗺️ ⬛⬛⬛⬛⬛⬛');
});

test('projection: same formula for maps and stars; regions chosen by smallest box', () => {
  const eu = projectionOf('europe');
  assert.equal(eu.width, 1000);
  const [x, y] = projectPoint(eu.north, eu.west, eu);
  assert.deepEqual([x, y], [0, 0], 'north-west corner is the origin');
  const [x2, y2] = projectPoint(eu.south, eu.east, eu);
  assert.ok(Math.abs(x2 - 1000) < 1e-9 && Math.abs(y2 - eu.height) < 1e-6);
  assert.equal(regionFor([{ lat: 48.9, lng: 2.3 }]), 'europe');
  assert.equal(regionFor([{ lat: 35.7, lng: 139.7 }]), 'east-asia', 'Tokyo is inside East Asia');
  assert.equal(regionFor([{ lat: -33.9, lng: 151.2 }]), 'world', 'Sydney is outside the listed regions');
  assert.equal(regionFor([{ lat: 37.5, lng: 127 }, { lat: 39.9, lng: 116.4 }]), 'east-asia');
  assert.equal(regionFor([{ lat: 40, lng: -3 }, { lat: 45, lng: -75 }]), 'world');
  assert.ok(Object.keys(REGIONS).includes('world'));
});

test('normalisation used for the search keeps accents and case out', () => {
  assert.equal(norm('Kylian Mbappé'), norm('kylian mbappe'));
});
