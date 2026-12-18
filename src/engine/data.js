/* Loads the static data of a sport (see docs/DATA.md). Cached per page. Paths are relative to this module so the
   same code works from / and from /play/<game>/. */

const useFixtures = typeof location !== 'undefined' && new URLSearchParams(location.search).get('data') === 'fixtures';
const BASE = new URL(useFixtures ? '../../tests/fixtures/' : '../../data/', import.meta.url);
const cache = new Map();

export async function loadJSON(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(new URL(path, BASE)).then((r) => {
      if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
      return r.json();
    }));
  }
  return cache.get(path);
}

/** Like loadJSON but resolves to `fallback` when the file is missing (optional files). */
export async function loadOptional(path, fallback = null) {
  try { return await loadJSON(path); } catch { return fallback; }
}

/**
 * Everything a game needs about one sport:
 * { sport, teams, players, teamById: Map, playerById: Map, extra: { editions? } }
 * Players get `names` (name + aliases) for searching.
 */
export async function loadSport(sport) {
  const [teams, players, editions] = await Promise.all([
    loadJSON(`${sport}/teams.json`),
    loadJSON(`${sport}/players.json`),
    sport === 'olympics' ? loadOptional('olympics/editions.json', []) : Promise.resolve(null),
  ]);
  for (const p of players) p.names ??= [p.name, ...(p.aliases ?? [])];
  for (const tm of teams) tm.names ??= [tm.name, tm.short, ...(tm.aliases ?? [])].filter(Boolean);
  return {
    sport, teams, players,
    teamById: new Map(teams.map((x) => [x.id, x])),
    playerById: new Map(players.map((x) => [x.id, x])),
    extra: { editions: editions ? new Map(editions.map((e) => [e.id, e])) : null },
  };
}

export const loadLists = (sport) => loadJSON(`${sport}/lists.json`);
