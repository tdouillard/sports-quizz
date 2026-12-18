/* Connections: what a player "is" for the puzzle, per sport. Pure (no DOM, no fetch), importable from Node.
   attributesOf(sport, data, player) → [{ kind, arg }]. A category is one (kind, arg) pair; the generator in logic.js
   picks 4 of them. The adapters below are the per-sport part: when a sport lacks a field, the attribute is skipped. */

export const KINDS = ['team', 'nat', 'pos', 'sport', 'decade', 'league', 'region', 'honour', 'edition', 'both'];

/** Base difficulty per kind (1 = easy). Final level also depends on the average fame of the four names. */
export const KIND_BASE = { team: 1, nat: 1, pos: 1, sport: 1, decade: 1.5, league: 1.5, region: 2, honour: 2, edition: 2.5, both: 3 };

const POSITIONS = {
  nba: new Set(['G', 'F', 'C']),
  football: new Set(['GK', 'DF', 'MF', 'FW']),
  lol: new Set(['top', 'jungle', 'mid', 'bot', 'support']),
};
/** Football leagues that get a 'league' category (the others would be too vague). */
const LEAGUES = new Set(['eng', 'esp', 'ita', 'ger', 'fra']);

/** teamId → team, built once per data object. */
const teamMaps = new WeakMap();
export function teamMap(data) {
  if (data.teamById) return data.teamById;
  let m = teamMaps.get(data);
  if (!m) { m = new Map(data.teams.map((x) => [x.id, x])); teamMaps.set(data, m); }
  return m;
}

/** Club / national / esports teams of a player, in career order, without duplicates and only known ids. */
export function teamIdsOf(data, player) {
  const known = teamMap(data);
  const ids = [];
  for (const s of player.stints ?? []) {
    if (s?.teamId && known.has(s.teamId) && !ids.includes(s.teamId)) ids.push(s.teamId);
  }
  return ids;
}

export function birthYear(born) {
  const y = parseInt(String(born ?? '').slice(0, 4), 10);
  return Number.isFinite(y) && y > 1800 ? y : null;
}

/** All attributes of one player for one sport. Each is { kind, arg: string }. */
export function attributesOf(sport, data, player) {
  const out = [];
  const add = (kind, arg) => { if (arg != null && arg !== '') out.push({ kind, arg: String(arg) }); };
  const known = teamMap(data);
  const teams = sport === 'olympics' ? [] : teamIdsOf(data, player);

  for (const c of player.nationality ?? []) add('nat', String(c).toLowerCase());

  const y = birthYear(player.born);
  if (y) add('decade', Math.floor(y / 10) * 10);

  for (const pos of player.positions ?? []) {
    if (sport === 'olympics') add('sport', pos);
    else if (POSITIONS[sport]?.has(pos)) add('pos', pos);
  }

  for (const h of player.honours ?? []) {
    add('honour', h.kind);
    if (sport === 'olympics' && h.edition) add('edition', h.edition);
  }

  for (const id of teams) add('team', id);

  if (sport === 'football') {
    const leagues = new Set();
    for (const id of teams) { const lg = known.get(id)?.league; if (LEAGUES.has(lg)) leagues.add(lg); }
    for (const lg of leagues) add('league', lg);
  }
  if (sport === 'lol') {
    const regions = new Set();
    for (const id of teams) { const g = known.get(id)?.group; if (g) regions.add(String(g).toLowerCase()); }
    for (const r of regions) add('region', r);
  }

  // "played for both A and B": every pair of distinct teams of the career (sorted id pair)
  if (teams.length >= 2) {
    for (let i = 0; i < teams.length; i++) {
      for (let j = i + 1; j < teams.length; j++) {
        const [a, b] = [teams[i], teams[j]].sort();
        add('both', `${a}+${b}`);
      }
    }
  }
  return out;
}

/** Category key of an attribute: 'kind:arg'. */
export const keyOf = (a) => `${a.kind}:${a.arg}`;
