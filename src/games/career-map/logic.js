/* Career map: pure logic (no DOM, no fetch). Turns a player's career into stops, picks the daily answer, tracks hints,
   builds the score and the share text. Importable from Node (tests/career-map.test.js). */

import { pick } from '../../engine/seed.js';
import { regionFor } from './projection.js';

export const MAX_GUESSES = 6;
/** Hints in the order they unlock: hint k is visible once k wrong guesses are made. */
export const HINTS = ['years', 'clubs', 'nationality', 'position', 'initials'];
/** Daily answers: famous first. Each step is used only when the pool above it is too small. */
export const FAME_STEPS = [65, 50, 0];
export const MIN_POOL = 10;

const MEDAL_KINDS = new Set(['gold', 'silver', 'bronze']);
export const isOlympics = (sport) => sport === 'olympics';

/** Where a club was at a given season: the team's history entry covering `year`, else its current home. */
export function placeOf(team, year) {
  const h = (team.history ?? []).find((x) => year != null && x.from <= year && (x.to == null || year <= x.to));
  if (h && h.lat != null && h.lng != null) {
    return { city: h.city ?? team.city, name: h.name ?? team.name, lat: h.lat, lng: h.lng };
  }
  return { city: team.city, name: team.name, lat: team.lat, lng: team.lng };
}

/**
 * Stops of a club career. Consecutive stints at the same club in the same city merge into one stop.
 * Stop: { teamId, team: { id, name, short, colours }, city, country, lat, lng, from, to (null = current), loan, medals, edition }
 */
export function careerStops(player, teamById) {
  const stops = [];
  for (const s of player.stints ?? []) {
    const team = teamById.get(s.teamId);
    if (!team) continue;
    const place = placeOf(team, s.from);
    if (place.lat == null || place.lng == null) continue;
    const prev = stops[stops.length - 1];
    if (prev && prev.teamId === team.id && prev.city === place.city) {
      prev.to = s.to ?? null;
      continue;
    }
    stops.push({
      teamId: team.id,
      team: { id: team.id, name: place.name, short: team.short, colours: team.colours },
      city: place.city, country: team.country, lat: place.lat, lng: place.lng,
      from: s.from ?? null, to: s.to ?? null, loan: !!s.loan, medals: 0, edition: null,
    });
  }
  return stops;
}

/**
 * Olympic stops: host city of each Games where the athlete won a medal, oldest first. Stars are sized by medals.
 * editions: Map id → Edition (see docs/DATA.md).
 */
export function olympicStops(player, editions) {
  if (!editions) return [];
  const byEdition = new Map();
  for (const h of player.honours ?? []) {
    if (!MEDAL_KINDS.has(h.kind) || !h.edition) continue;
    const ed = editions.get(h.edition);
    if (!ed || ed.lat == null || ed.lng == null) continue;
    let s = byEdition.get(ed.id);
    if (!s) {
      s = {
        teamId: null, team: null, city: ed.city, country: ed.country, lat: ed.lat, lng: ed.lng,
        from: ed.year, to: ed.year, loan: false, medals: 0, edition: ed.id, season: ed.season,
      };
      byEdition.set(ed.id, s);
    }
    s.medals += 1;
  }
  return [...byEdition.values()].sort((a, b) => a.from - b.from);
}

/** Stops for any sport: clubs (NBA, football, LoL) or Games (Olympics). `data` is loadSport()'s result. */
export function stopsOf(player, sport, data) {
  return isOlympics(sport)
    ? olympicStops(player, data.extra?.editions ?? null)
    : careerStops(player, data.teamById);
}

/** A career that can be drawn and guessed: 3+ stops in 3+ distinct places (Olympics: 2+ editions). LoL orgs of one
    region often share a city, so LoL also needs 2+ countries (a move between regions makes the map meaningful). */
export function isEligible(stops, sport) {
  if (isOlympics(sport)) return stops.length >= 2;
  const places = new Set(stops.map((s) => `${s.lat?.toFixed?.(1)}:${s.lng?.toFixed?.(1)}`)).size;
  if (stops.length < 3 || places < 3) return false;
  if (sport === 'lol' && new Set(stops.map((s) => s.country)).size < 2) return false;
  return true;
}

/** All players with an eligible career: [{ player, stops }] in data order. */
export function candidates(data, sport) {
  const out = [];
  for (const player of data.players) {
    const stops = stopsOf(player, sport, data);
    if (isEligible(stops, sport)) out.push({ player, stops });
  }
  return out;
}

/** Daily answer: one rng call. Famous careers first (fame ≥ 65, then ≥ 50, then anyone). */
export function pickAnswer(rng, entries) {
  if (!entries.length) return null;
  for (const min of FAME_STEPS) {
    const pool = entries.filter((e) => (e.player.fame ?? 0) >= min);
    if (pool.length >= MIN_POOL || min === 0) return pick(rng, pool.length ? pool : entries);
  }
  return null;
}

/** The puzzle: { answer: Player, stops, region } or null when no player has an eligible career. */
export function makePuzzle(data, sport, rng) {
  const choice = pickAnswer(rng, candidates(data, sport));
  if (!choice) return null;
  return { answer: choice.player, stops: choice.stops, region: regionFor(choice.stops) };
}

/** Which hints are visible for a number of wrong guesses. */
export function hintsRevealed(wrong) {
  const out = {};
  HINTS.forEach((h, i) => { out[h] = wrong > i; });
  return out;
}

export const wrongCount = (guesses) => guesses.filter((g) => !g.hit).length;

/** Whether the game is over, and whether it was won. guesses: [{ id, name, hit }]. */
export function outcome(guesses) {
  const won = guesses.some((g) => g.hit);
  return { won, done: won || guesses.length >= MAX_GUESSES };
}

/** 'JD'-style initials: "Zinedine Zidane" → "Z. Z.". */
export function initialsOf(name) {
  return String(name ?? '').trim().split(/\s+/).filter(Boolean)
    .map((w) => `${Array.from(w)[0].toUpperCase()}.`).join(' ');
}

/** Score for the stats: guesses used when won (lower is better), 'X' when lost. */
export function scoreOf({ won, guessesUsed }) {
  return won ? { score: guessesUsed, numeric: guessesUsed } : { score: 'X' };
}

/** Share text: title line with the score, then one square per guess (🟩 = the right player). */
export function shareText({ sport, puzzleNo, won, guessesUsed }) {
  const squares = won ? '⬛'.repeat(guessesUsed - 1) + '🟩' : '⬛'.repeat(MAX_GUESSES);
  const score = won ? `${guessesUsed}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
  return `Daily Games · Career map ${sport} #${puzzleNo} ${score}\n🗺️ ${squares}`;
}

/** Years label of a stop: "1989–1992", "2004" (single season), "2010–" (still there). */
export function yearsOf(stop) {
  if (stop.from == null) return '';
  if (stop.to == null) return `${stop.from}–`;
  return stop.from === stop.to ? `${stop.from}` : `${stop.from}–${stop.to}`;
}
