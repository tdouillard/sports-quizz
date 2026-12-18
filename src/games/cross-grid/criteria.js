/* Cross grid criteria: pure adapters (no DOM, no i18n), one set of rules per sport through the data shape.
   Every player gets a set of string keys; a criterion is one key:
     team:<teamId>          played for a team (any stint)
     nat:<cc>               nationality
     hon:<kind>             won an honour (any)
     honteam:<kind>:<teamId> honour won with a team (champion with Lakers)
     pos:<code>             position (olympics: sport slug)
     era:<decade>           played in a given decade (stint overlaps it)
     lg:<league>            played in a league (football, LoL)
     conf:<east|west>       NBA conference
     ed:<editionId>         medal at an edition (olympics)
     goldnat:<cc>           country × gold medallist (olympics)
     natsport:<cc>:<sport>  country × sport (olympics)
   criterion = { id, kind, label, visual, members, test(player) }
     members: indexes into data.players of the players that have the key (built once)
     label:   { key, vars } (i18n key, vars are labels) | { text } | { country: cc }, resolved in view.js
     visual:  { type: 'team', team } | { type: 'flag', code } | { type: 'icon', icon } | { type: 'text', text } */

const TEAM_HONOURS = new Set(['champion', 'league-title', 'ucl', 'cup', 'worlds', 'msi', 'regional-title']);
const HON_KINDS = new Set([
  'champion', 'mvp', 'finals-mvp', 'all-star', 'roy', 'dpoy', 'scoring-champ', 'hof',
  'league-title', 'ucl', 'ballon-dor', 'world-cup', 'euro', 'copa-america', 'afcon', 'golden-boot', 'cup',
  'gold', 'silver', 'bronze', 'worlds', 'msi', 'regional-title', 'worlds-finals-mvp',
]);
const POS_KEYS = new Set(['G', 'F', 'C', 'GK', 'DF', 'MF', 'FW', 'top', 'jungle', 'mid', 'bot', 'support']);
const LEAGUE_NAMES = { eng: 'Premier League', esp: 'La Liga', ita: 'Serie A', ger: 'Bundesliga', fra: 'Ligue 1', lck: 'LCK', lpl: 'LPL', lec: 'LEC', lcs: 'LCS' };
const NOT_A_LEAGUE = new Set(['nba', 'oly', 'other']);
const HON_ICON = { gold: 'medal', silver: 'medal', bronze: 'medal' };
const SPORT_ICON = { nba: 'basketball', football: 'ball', olympics: 'medal', lol: 'gamepad' };

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Short team name for labels: first alias (nickname) when there is one. */
export const shortName = (team) => team.aliases?.[0] ?? team.name;

/** ctx = { sport, teamById, editions, year, memo }. The memo caches keys per player object. */
export function playerKeys(p, ctx) {
  const hit = ctx.memo.get(p);
  if (hit) return hit;
  const keys = new Set();
  const nat = p.nationality ?? [];
  for (const cc of nat) keys.add(`nat:${cc}`);
  for (const pos of p.positions ?? []) {
    keys.add(`pos:${pos}`);
    if (ctx.sport === 'olympics') for (const cc of nat) keys.add(`natsport:${cc}:${pos}`);
  }
  for (const s of p.stints ?? []) {
    const team = ctx.teamById.get(s.teamId);
    if (!team) continue;
    keys.add(`team:${team.id}`);
    if (team.league && !NOT_A_LEAGUE.has(team.league)) keys.add(`lg:${team.league}`);
    if (ctx.sport === 'nba' && team.group) keys.add(`conf:${team.group}`);
    const from = Number(s.from);
    if (!from) continue;
    const to = Math.max(from, s.to == null ? ctx.year : Number(s.to));
    for (let d = Math.floor(from / 10) * 10; d <= Math.floor(to / 10) * 10; d += 10) keys.add(`era:${d}`);
  }
  for (const h of p.honours ?? []) {
    keys.add(`hon:${h.kind}`);
    if (h.teamId && TEAM_HONOURS.has(h.kind) && ctx.teamById.has(h.teamId)) keys.add(`honteam:${h.kind}:${h.teamId}`);
    if (h.edition) keys.add(`ed:${h.edition}`);
    if (h.kind === 'gold') for (const cc of nat) keys.add(`goldnat:${cc}`);
  }
  ctx.memo.set(p, keys);
  return keys;
}

function editionName(id, ctx) {
  const e = ctx.editions?.get(id);
  if (e?.city) return `${e.city} ${e.year}`;
  const m = /^(\d{4})-(\w+)$/.exec(id);
  return m ? `${m[1]} ${cap(m[2])}` : id;
}

const honLabel = (kind) => (HON_KINDS.has(kind) ? { key: `cross-grid.hon.${kind}` } : { text: kind });

/** Label, visual and kind for one key, or null when the key cannot be shown (unknown team). */
export function describeKey(key, ctx) {
  const [head, a, b] = key.split(':');
  switch (head) {
    case 'team': {
      const team = ctx.teamById.get(a);
      return team && { kind: 'team', label: { text: team.name }, visual: { type: 'team', team } };
    }
    case 'nat':
      return { kind: 'nationality', label: { country: a }, visual: { type: 'flag', code: a } };
    case 'hon':
      return { kind: 'honour', label: honLabel(a), visual: { type: 'icon', icon: HON_ICON[a] ?? 'trophy' } };
    case 'honteam': {
      const team = ctx.teamById.get(b);
      return team && {
        kind: 'honour-team',
        label: { key: 'cross-grid.honWith', vars: { hon: honLabel(a), team: { text: shortName(team) } } },
        visual: { type: 'team', team },
      };
    }
    case 'pos':
      if (ctx.sport === 'olympics') return { kind: 'position', label: { text: cap(a) }, visual: { type: 'icon', icon: 'medal' } };
      return {
        kind: 'position',
        label: POS_KEYS.has(a) ? { key: `cross-grid.pos.${a}` } : { text: a },
        visual: { type: 'text', text: a.toUpperCase() },
      };
    case 'era':
      return { kind: 'era', label: { key: 'cross-grid.era', vars: { decade: { text: a } } }, visual: { type: 'icon', icon: 'clock' } };
    case 'lg':
      return {
        kind: 'league',
        label: { key: 'cross-grid.leagueAny', vars: { name: { text: LEAGUE_NAMES[a] ?? a.toUpperCase() } } },
        visual: { type: 'icon', icon: SPORT_ICON[ctx.sport] ?? 'shield' },
      };
    case 'conf':
      return { kind: 'conference', label: { key: `cross-grid.conf.${a}` }, visual: { type: 'icon', icon: 'map' } };
    case 'ed':
      return { kind: 'edition', label: { key: 'cross-grid.medalAt', vars: { edition: { text: editionName(a, ctx) } } }, visual: { type: 'icon', icon: 'medal' } };
    case 'goldnat':
      return { kind: 'gold-country', label: { key: 'cross-grid.goldOf', vars: { country: { country: a } } }, visual: { type: 'flag', code: a } };
    case 'natsport':
      return {
        kind: 'country-sport',
        label: { key: 'cross-grid.cross', vars: { a: { country: a }, b: { text: cap(b) } } },
        visual: { type: 'flag', code: a },
      };
    default:
      return null;
  }
}

/**
 * All criteria the data supports, sorted by id (so the same data always gives the same list).
 * Criteria with fewer than `minMembers` players are dropped. `year` closes stints with to = null.
 */
export function buildCriteria(data, { year = new Date().getUTCFullYear(), minMembers = 3 } = {}) {
  const ctx = {
    sport: data.sport,
    teamById: data.teamById ?? new Map(data.teams.map((x) => [x.id, x])),
    editions: data.extra?.editions ?? null,
    year,
    memo: new WeakMap(),
  };
  const index = new Map();
  data.players.forEach((p, i) => {
    for (const k of playerKeys(p, ctx)) {
      let list = index.get(k);
      if (!list) index.set(k, (list = []));
      list.push(i);
    }
  });
  const out = [];
  for (const [key, members] of index) {
    if (members.length < minMembers) continue;
    // football: team criteria only for clubs of the 5 major leagues (careers also hold clubs elsewhere)
    if (ctx.sport === 'football' && (key.startsWith('team:') || key.startsWith('honteam:'))) {
      const team = ctx.teamById.get(key.split(':').pop());
      if (!team || team.league === 'other') continue;
    }
    const d = describeKey(key, ctx);
    if (!d) continue;
    out.push({ id: key, ...d, members, test: (p) => playerKeys(p, ctx).has(key) });
  }
  out.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return out;
}
