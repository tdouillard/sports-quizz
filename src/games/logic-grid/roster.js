/* The grid's teams grouped the way hints talk about them (pure, no DOM; importable from Node):
   NBA → conference, then division; football → league; LoL → region (league); Olympics → continent, then country.
   rec = { id, nick, group, division, league, country, season } (see main.js infoOf). */

import { continentOf } from './clues.js';

const L = (en, fr, de) => ({ en, fr, de });
const CONF = { east: L('Eastern Conference', 'Conférence Est', 'Eastern Conference'), west: L('Western Conference', 'Conférence Ouest', 'Western Conference') };
const DIVISION = {
  atlantic: L('Atlantic', 'Atlantique', 'Atlantic'), central: L('Central', 'Centrale', 'Central'),
  southeast: L('Southeast', 'Sud-Est', 'Southeast'), northwest: L('Northwest', 'Nord-Ouest', 'Northwest'),
  pacific: L('Pacific', 'Pacifique', 'Pacific'), southwest: L('Southwest', 'Sud-Ouest', 'Southwest'),
};
const LEAGUE = {
  eng: L('Premier League (England)', 'Premier League (Angleterre)', 'Premier League (England)'),
  esp: L('LaLiga (Spain)', 'LaLiga (Espagne)', 'LaLiga (Spanien)'),
  ita: L('Serie A (Italy)', 'Serie A (Italie)', 'Serie A (Italien)'),
  ger: L('Bundesliga (Germany)', 'Bundesliga (Allemagne)', 'Bundesliga (Deutschland)'),
  fra: L('Ligue 1 (France)', 'Ligue 1 (France)', 'Ligue 1 (Frankreich)'),
  lck: L('LCK (Korea)', 'LCK (Corée)', 'LCK (Korea)'), lpl: L('LPL (China)', 'LPL (Chine)', 'LPL (China)'),
  lcs: L('LCS (North America)', 'LCS (Amérique du Nord)', 'LCS (Nordamerika)'), lec: L('LEC (Europe)', 'LEC (Europe)', 'LEC (Europa)'),
};
const CONTINENT = {
  eu: L('Europe', 'Europe', 'Europa'), as: L('Asia', 'Asie', 'Asien'), af: L('Africa', 'Afrique', 'Afrika'),
  am: L('Americas', 'Amériques', 'Amerika'), oc: L('Oceania', 'Océanie', 'Ozeanien'),
};
const OTHER = L('Other', 'Autres', 'Andere');

const COUNTRY = { yu: L('Yugoslavia', 'Yougoslavie', 'Jugoslawien') }; // historic codes Intl renames (yu → Serbia)
function countryLabel(code) {
  if (COUNTRY[code]) return COUNTRY[code];
  const name = (lang) => {
    try { return new Intl.DisplayNames([lang], { type: 'region' }).of(code.toUpperCase()) ?? code.toUpperCase(); } catch { return code.toUpperCase(); }
  };
  return L(name('en'), name('fr'), name('de'));
}

/** [main key, main label, sub key, sub label]: the two levels a team is listed under. */
function levels(r) {
  if (CONF[r.group]) return [r.group, CONF[r.group], r.division ?? '', DIVISION[r.division] ?? null];
  if (r.season) {
    const c = continentOf(r.country);
    return [c ?? 'other', CONTINENT[c] ?? OTHER, r.country ?? '', r.country ? countryLabel(r.country) : null];
  }
  if (LEAGUE[r.league]) return [r.league, LEAGUE[r.league], '', null];
  return ['other', OTHER, '', null];
}

const ORDER = ['east', 'west', 'eng', 'esp', 'ita', 'ger', 'fra', 'lck', 'lpl', 'lec', 'lcs', 'eu', 'am', 'as', 'oc', 'af', 'other'];
const rank = (k) => { const i = ORDER.indexOf(k); return i < 0 ? ORDER.length : i; };
const lang = (x) => x?.en ?? '';

/**
 * Groups records: [{ key, label, subs: [{ key, label|null, items: rec[] }] }]. Main groups follow ORDER, subgroups and
 * teams are alphabetical (subgroup by English label, team by nick).
 */
export function rosterGroups(recs) {
  const main = new Map();
  for (const r of recs) {
    const [mk, ml, sk, sl] = levels(r);
    if (!main.has(mk)) main.set(mk, { key: mk, label: ml, subs: new Map() });
    const subs = main.get(mk).subs;
    if (!subs.has(sk)) subs.set(sk, { key: sk, label: sl, items: [] });
    subs.get(sk).items.push(r);
  }
  return [...main.values()]
    .sort((a, b) => rank(a.key) - rank(b.key) || (lang(a.label) < lang(b.label) ? -1 : 1))
    .map((g) => ({
      ...g,
      subs: [...g.subs.values()]
        .sort((a, b) => (lang(a.label) < lang(b.label) ? -1 : 1))
        .map((s) => ({ ...s, items: s.items.slice().sort((a, b) => a.nick.localeCompare(b.nick)) })),
    }));
}
