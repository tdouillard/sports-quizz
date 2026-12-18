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

/* ---------- NBA ---------- */

const draftAttr = {
  key: 'draft', label: L('Draft pick', 'Choix de draft', 'Draft-Pick'), numeric: true, hintRank: 6,
  value: (p) => {
    const d = p.extra?.draft;
    if (!d) return null;
    return { text: d.pick == null ? t('mystery.undrafted') : `#${d.pick}` };
  },
  compare: (g, a) => {
    const gd = g.extra?.draft, ad = a.extra?.draft;
    if (!gd || !ad) return NA;
    const gu = gd.pick == null, au = ad.pick == null;
    if (gu || au) return gu && au ? OK : BAD;
    return numCompare(gd.pick, ad.pick, 3);
  },
};

const nbaAttributes = [
  teamAttr({ key: 'team', label: L('Last team', 'Dernière équipe', 'Letztes Team'), hintRank: 7 }),
  valueAttr({
    key: 'conference', label: L('Conference', 'Conférence', 'Conference'), hintRank: 2,
    get: (p, d) => teamOf(p, d)?.group ?? null,
    fmt: (g) => t(g === 'east' ? 'mystery.east' : 'mystery.west'),
  }),
  setAttr({ key: 'position', label: L('Position', 'Poste', 'Position'), hintRank: 1, get: (p) => p.positions ?? [], fmt: (x) => x.toUpperCase() }),
  numAttr({ key: 'height', label: L('Height', 'Taille', 'Größe'), get: (p) => p.heightCm ?? null, range: 5, fmt: (v) => `${v} cm`, hintRank: 5 }),
  numAttr({ key: 'born', label: L('Born', 'Naissance', 'Geburt'), get: (p) => bornYear(p), range: 2, hintRank: 3 }),
  numAttr({ key: 'number', label: L('Number', 'Numéro', 'Nummer'), get: (p) => p.number ?? null, range: 2, hintRank: 4 }),
  draftAttr,
];

/* ---------- Football ---------- */

const footballAttributes = [
  setAttr({ key: 'position', label: L('Position', 'Poste', 'Position'), hintRank: 1, get: (p) => p.positions ?? [], fmt: (x) => x.toUpperCase() }),
  nationalityAttr(2),
  leagueAttr({ label: L('League', 'Championnat', 'Liga'), hintRank: 3, names: { eng: 'Premier League', esp: 'La Liga', ita: 'Serie A', ger: 'Bundesliga', fra: 'Ligue 1' } }),
  numAttr({ key: 'born', label: L('Born', 'Naissance', 'Geburt'), get: (p) => bornYear(p), range: 2, hintRank: 4 }),
  numAttr({ key: 'number', label: L('Number', 'Numéro', 'Nummer'), get: (p) => p.number ?? null, range: 2, hintRank: 5 }),
  teamAttr({ key: 'club', label: L('Last club', 'Dernier club', 'Letzter Verein'), hintRank: 6 }),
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
  teamAttr({ key: 'team', label: L('Last team', 'Dernière équipe', 'Letztes Team'), hintRank: 6 }),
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
const countMedals = (p, kinds) => {
  if (!Array.isArray(p.honours)) return null;
  return p.honours.filter((h) => kinds.includes(h.kind)).length;
};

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
];

const BY_SPORT = { nba: nbaAttributes, football: footballAttributes, lol: lolAttributes, olympics: olympicsAttributes };

/** Attributes for a sport, in display order. Unknown sport → []. */
export function attributesFor(sport) {
  return BY_SPORT[sport] ?? [];
}
