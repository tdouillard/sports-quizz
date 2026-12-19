/* Attribute adapters per sport. Pure (no DOM, no fetch): importable from Node tests.
   Each attribute:
     key, label {en,fr,de}, numeric?: boolean (shows up/down arrows), hintRank (lower = revealed first)
     value(player, data) → display | null      display = { text, team?: Team, flags?: string[] }
     compare(guess, answer, data) → { status: 'ok'|'close'|'bad'|'na', dir: 'up'|'down'|null }
       dir tells where the ANSWER is compared to the guess: 'up' = answer is higher.
   Attributes the data lacks for a player return null / 'na' so the cell shows a dash. */

import { t, getLang } from '../../engine/i18n.js';
import { countryName } from '../../ui/badge.js';

const L = (en, fr, de) => ({ en, fr, de });
const OK = Object.freeze({ status: 'ok', dir: null });
const CLOSE = Object.freeze({ status: 'close', dir: null });
const BAD = Object.freeze({ status: 'bad', dir: null });
const NA = Object.freeze({ status: 'na', dir: null });

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const overlaps = (a, b) => a.some((x) => b.includes(x));
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

/* ---------- career helpers ---------- */

const endOf = (s) => (s.to == null ? Infinity : s.to);

/** The most recent stint (null `to` = still playing). Ties broken by the later start. */
export function lastStint(p) {
  const stints = p?.stints ?? [];
  if (!stints.length) return null;
  return stints.reduce((best, cur) => {
    const eb = endOf(best), ec = endOf(cur);
    if (ec > eb || (ec === eb && (cur.from ?? 0) >= (best.from ?? 0))) return cur;
    return best;
  });
}
export const lastTeamId = (p) => lastStint(p)?.teamId ?? null;
export const careerTeamIds = (p) => [...new Set((p?.stints ?? []).map((s) => s.teamId))];

const teamOf = (p, data) => {
  const id = lastTeamId(p);
  return id ? data.teamById?.get(id) ?? null : null;
};

const bornYear = (p) => {
  if (!p?.born) return null;
  const y = parseInt(String(p.born).slice(0, 4), 10);
  return Number.isFinite(y) ? y : null;
};

/** Number of honours of the given kinds (null when the player has no honours list at all). */
const countHonours = (p, kinds) => (Array.isArray(p.honours) ? p.honours.filter((h) => kinds.includes(h.kind)).length : null);

/** Numeric closeness: exact → ok; within `range` → close; else bad. Arrow says where the answer is. */
function numCompare(gv, av, range) {
  if (gv == null || av == null) return NA;
  if (gv === av) return OK;
  return { status: Math.abs(av - gv) <= range ? 'close' : 'bad', dir: av > gv ? 'up' : 'down' };
}

/* ---------- attribute builders ---------- */

function numAttr({ key, label, get, range, fmt = String, hintRank }) {
  return {
    key, label, numeric: true, hintRank,
    value: (p, data) => {
      const v = get(p, data);
      return v == null ? null : { text: fmt(v) };
    },
    compare: (g, a, data) => numCompare(get(g, data), get(a, data), range),
  };
}

/** A single categorical value: ok when equal, bad otherwise. */
function valueAttr({ key, label, get, fmt = String, hintRank }) {
  return {
    key, label, hintRank,
    value: (p, data) => {
      const v = get(p, data);
      return v == null ? null : { text: fmt(v) };
    },
    compare: (g, a, data) => {
      const gv = get(g, data), av = get(a, data);
      if (gv == null || av == null) return NA;
      return gv === av ? OK : BAD;
    },
  };
}

/** A set of codes (positions, roles): ok same set, close overlap, bad none. */
function setAttr({ key, label, get, fmt = (x) => x, hintRank }) {
  return {
    key, label, hintRank,
    value: (p, data) => {
      const arr = get(p, data);
      return arr.length ? { text: arr.map(fmt).join(' / ') } : null;
    },
    compare: (g, a, data) => {
      const gs = get(g, data), as = get(a, data);
      if (!gs.length || !as.length) return NA;
      if (sameSet(gs, as)) return OK;
      return overlaps(gs, as) ? CLOSE : BAD;
    },
  };
}

/** Last team as a monogram. Close when the answer ever played for the guessed player's last team. */
function teamAttr({ key, label, hintRank, asFlag = false }) {
  const idOf = lastTeamId;
  return {
    key, label, hintRank,
    value: (p, data) => {
      const id = idOf(p);
      if (!id) return null;
      const tm = data.teamById?.get(id);
      if (asFlag) return { text: tm?.name ?? id, flags: tm?.country ? [tm.country] : [] };
      return { text: tm?.name ?? id, team: tm ?? null };
    },
    compare: (g, a) => {
      const gid = idOf(g), aid = idOf(a);
      if (!gid || !aid) return NA;
      if (gid === aid) return OK;
      return careerTeamIds(a).includes(gid) ? CLOSE : BAD;
    },
  };
}

/** Nationality: flags + name of the main nationality. Close when any nationality is shared. */
const nationalityAttr = (hintRank) => ({
  key: 'nationality', label: L('Nationality', 'Nationalité', 'Nationalität'), hintRank,
  value: (p) => {
    const n = p.nationality ?? [];
    return n.length ? { text: countryName(n[0], getLang()), flags: n } : null;
  },
  compare: (g, a) => {
    const gn = g.nationality ?? [], an = a.nationality ?? [];
    if (!gn.length || !an.length) return NA;
    if (gn[0] === an[0]) return OK;
    return overlaps(gn, an) ? CLOSE : BAD;
  },
});

/** League code of the last team. Close (LoL) when only the region matches. */
function leagueAttr({ key = 'league', label, hintRank, region = false, names = {} }) {
  const leagueName = (code) => names[code] ?? (code === 'other' ? t('mystery.other') : String(code).toUpperCase());
  return {
    key, label, hintRank,
    value: (p, data) => {
      const tm = teamOf(p, data);
      return tm?.league ? { text: leagueName(tm.league) } : null;
    },
    compare: (g, a, data) => {
      const gt = teamOf(g, data), at = teamOf(a, data);
      if (!gt?.league || !at?.league) return NA;
      if (gt.league === at.league) return OK;
      return region && gt.group && gt.group === at.group ? CLOSE : BAD;
    },
  };
}

/** League titles (or European / World Cup titles): a count of honours of the given kinds, close within `range`. */
const titlesAttr = ({ key = 'titles', label, kinds, range, hintRank }) =>
  numAttr({ key, label, get: (p) => countHonours(p, kinds), range, hintRank });

/* ---------- NBA ---------- */

/* NBA draft. Three states from `extra.draft`:
     missing object → unknown (the data has no draft info: dash, never a hint)
     present, with pick or year null → undrafted
     present, with pick and year → drafted */
const UNKNOWN = 'unknown', UNDRAFTED = 'undrafted', DRAFTED = 'drafted';
const draftState = (p) => {
  const d = p.extra?.draft;
  if (!d) return UNKNOWN;
  return d.pick == null || d.year == null ? UNDRAFTED : DRAFTED;
};

/** Shared compare for the draft columns: unknown on either side is na; undrafted only matches undrafted. */
function draftCompare(g, a, get, range) {
  const gs = draftState(g), as = draftState(a);
  if (gs === UNKNOWN || as === UNKNOWN) return NA;
  if (gs === UNDRAFTED || as === UNDRAFTED) return gs === as ? OK : BAD;
  return numCompare(get(g), get(a), range);
}

const draftAttr = {
  key: 'draft', label: L('Draft pick', 'Choix de draft', 'Draft-Pick'), numeric: true, hintRank: 5,
  value: (p) => {
    const s = draftState(p);
    if (s === UNKNOWN) return null;
    return { text: s === UNDRAFTED ? t('mystery.undrafted') : `#${p.extra.draft.pick}` };
  },
  compare: (g, a) => draftCompare(g, a, (p) => p.extra.draft?.pick ?? null, 3),
};

const draftYearAttr = {
  key: 'draftYear', label: L('Draft year', 'Année de draft', 'Draft-Jahr'), numeric: true, hintRank: 6,
  value: (p) => {
    const s = draftState(p);
    if (s === UNKNOWN) return null;
    return { text: s === UNDRAFTED ? t('mystery.undrafted') : String(p.extra.draft.year) };
  },
  compare: (g, a) => draftCompare(g, a, (p) => p.extra.draft?.year ?? null, 3),
};

/** Retired: no stint is still open (`to` null). */
const retiredAttr = valueAttr({
  key: 'retired', label: L('Retired', 'Retraité', 'Im Ruhestand'), hintRank: 7,
  get: (p) => (p.stints?.length ? !p.stints.some((s) => s.to == null) : null),
  fmt: (v) => t(v ? 'mystery.yes' : 'mystery.no'),
});

const nbaAttributes = [
  setAttr({ key: 'position', label: L('Position', 'Poste', 'Position'), hintRank: 1, get: (p) => p.positions ?? [], fmt: (x) => x.toUpperCase() }),
  valueAttr({
    key: 'conference', label: L('Conference', 'Conférence', 'Conference'), hintRank: 2,
    get: (p, d) => teamOf(p, d)?.group ?? null,
    fmt: (g) => t(g === 'east' ? 'mystery.east' : 'mystery.west'),
  }),
  numAttr({ key: 'born', label: L('Born', 'Naissance', 'Geburt'), get: (p) => bornYear(p), range: 2, hintRank: 3 }),
  numAttr({ key: 'height', label: L('Height', 'Taille', 'Größe'), get: (p) => p.heightCm ?? null, range: 5, fmt: (v) => `${v} cm`, hintRank: 4 }),
  draftAttr,
  draftYearAttr,
  retiredAttr,
  titlesAttr({ label: L('League titles', 'Titres de ligue', 'Ligatitel'), kinds: ['champion'], range: 2, hintRank: 8 }),
  teamAttr({ key: 'team', label: L('Last team', 'Dernière équipe', 'Letztes Team'), hintRank: 9 }),
];

/* ---------- Football ---------- */

const footballAttributes = [
  setAttr({ key: 'position', label: L('Position', 'Poste', 'Position'), hintRank: 1, get: (p) => p.positions ?? [], fmt: (x) => x.toUpperCase() }),
  nationalityAttr(2),
  leagueAttr({ label: L('League', 'Championnat', 'Liga'), hintRank: 3, names: { eng: 'Premier League', esp: 'La Liga', ita: 'Serie A', ger: 'Bundesliga', fra: 'Ligue 1' } }),
  numAttr({ key: 'born', label: L('Born', 'Naissance', 'Geburt'), get: (p) => bornYear(p), range: 2, hintRank: 4 }),
  titlesAttr({ label: L('League titles', 'Titres de ligue', 'Ligatitel'), kinds: ['league-title'], range: 2, hintRank: 5 }),
  titlesAttr({ key: 'europe', label: L('European titles', 'Titres européens', 'Europapokal-Titel'), kinds: ['ucl'], range: 1, hintRank: 6 }),
  titlesAttr({ key: 'worldCups', label: L('World Cups', 'Coupes du monde', 'WM-Titel'), kinds: ['world-cup'], range: 1, hintRank: 7 }),
  teamAttr({ key: 'club', label: L('Last club', 'Dernier club', 'Letzter Verein'), hintRank: 8 }),
];

/* ---------- LoL ---------- */

const worldsCount = (p) => {
  if (p.stats?.worldsAppearances != null) return p.stats.worldsAppearances;
  if (!Array.isArray(p.honours)) return null;
  return new Set(p.honours.filter((h) => h.kind === 'worlds').map((h) => h.year)).size;
};

const lolAttributes = [
  setAttr({ key: 'role', label: L('Role', 'Rôle', 'Rolle'), hintRank: 1, get: (p) => p.positions ?? [], fmt: cap }),
  nationalityAttr(2),
  leagueAttr({ label: L('League', 'Ligue', 'Liga'), hintRank: 5, region: true }),
  numAttr({ key: 'born', label: L('Born', 'Naissance', 'Geburt'), get: (p) => bornYear(p), range: 2, hintRank: 3 }),
  numAttr({ key: 'worlds', label: L('Worlds', 'Worlds', 'Worlds'), get: (p) => worldsCount(p), range: 1, hintRank: 4 }),
  titlesAttr({ label: L('League titles', 'Titres de ligue', 'Ligatitel'), kinds: ['regional-title'], range: 2, hintRank: 6 }),
  teamAttr({ key: 'team', label: L('Last team', 'Dernière équipe', 'Letztes Team'), hintRank: 7 }),
];

/* ---------- Olympics ---------- */

const editionYear = (h) => (h.edition ? parseInt(String(h.edition).slice(0, 4), 10) : NaN);
const firstGames = (p) => {
  const years = [
    ...(p.honours ?? []).map(editionYear),
    ...(p.stints ?? []).map((s) => s.from),
  ].filter((y) => Number.isFinite(y));
  return years.length ? Math.min(...years) : null;
};
/** Latest Games year: from the medal editions and from the end of each national-team stint (`to`, else `from`). */
const lastGamesYear = (p) => {
  const years = [
    ...(p.honours ?? []).map(editionYear),
    ...(p.stints ?? []).map((s) => s.to ?? s.from),
  ].filter((y) => Number.isFinite(y));
  return years.length ? Math.max(...years) : null;
};
/** Season of the Games in `year`: from a medal edition ('2016-summer'), else from extra.season when it is one season. */
const gamesSeason = (p, year) => {
  const edition = (p.honours ?? []).find((h) => h.edition && editionYear(h) === year);
  const fromEdition = edition ? String(edition.edition).split('-')[1] : null;
  const s = fromEdition ?? p.extra?.season;
  if (s === 'summer') return t('mystery.summer');
  if (s === 'winter') return t('mystery.winter');
  return null;
};
const countMedals = (p, kinds) => countHonours(p, kinds);

const seasonAttr = {
  key: 'season', label: L('Season', 'Saison', 'Saison'), hintRank: 2,
  value: (p) => {
    const s = p.extra?.season;
    if (!s) return null;
    return { text: t(s === 'both' ? 'mystery.both' : s === 'winter' ? 'mystery.winter' : 'mystery.summer') };
  },
  compare: (g, a) => {
    const gs = g.extra?.season, as = a.extra?.season;
    if (!gs || !as) return NA;
    if (gs === as) return OK;
    return gs === 'both' || as === 'both' ? CLOSE : BAD;
  },
};

const lastGamesAttr = {
  key: 'lastGames', label: L('Last Games', 'Derniers JO', 'Letzte Spiele'), numeric: true, hintRank: 8,
  value: (p) => {
    const y = lastGamesYear(p);
    if (y == null) return null;
    const season = gamesSeason(p, y);
    return { text: season ? `${y} ${season}` : String(y) };
  },
  compare: (g, a) => numCompare(lastGamesYear(g), lastGamesYear(a), 4),
};

const olympicsAttributes = [
  setAttr({ key: 'sport', label: L('Sport', 'Sport', 'Sportart'), hintRank: 1, get: (p) => p.positions ?? [], fmt: (x) => cap(String(x).replace(/-/g, ' ')) }),
  seasonAttr,
  teamAttr({ key: 'country', label: L('Country', 'Pays', 'Land'), hintRank: 3, asFlag: true }),
  numAttr({ key: 'firstGames', label: L('First Games', 'Premiers JO', 'Erste Spiele'), get: (p) => firstGames(p), range: 8, hintRank: 4 }),
  numAttr({
    key: 'golds', label: L('Golds', 'Ors', 'Gold'), range: 1, hintRank: 5,
    get: (p) => (p.stats?.golds != null ? p.stats.golds : countMedals(p, ['gold'])),
  }),
  numAttr({
    key: 'medals', label: L('Medals', 'Médailles', 'Medaillen'), range: 2, hintRank: 6,
    get: (p) => (p.stats?.medals != null ? p.stats.medals : countMedals(p, ['gold', 'silver', 'bronze'])),
  }),
  numAttr({ key: 'born', label: L('Born', 'Naissance', 'Geburt'), get: (p) => bornYear(p), range: 3, hintRank: 7 }),
  lastGamesAttr,
];

const BY_SPORT = { nba: nbaAttributes, football: footballAttributes, lol: lolAttributes, olympics: olympicsAttributes };

/** Attributes for a sport, in display order. Unknown sport → []. */
export function attributesFor(sport) {
  return BY_SPORT[sport] ?? [];
}
