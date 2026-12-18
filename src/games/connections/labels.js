/* Localised labels for categories, levels and players (view side of Connections). */

import { t, getLang } from '../../engine/i18n.js';
import { countryName } from '../../ui/badge.js';

const LEAGUE_NAMES = { eng: 'Premier League', esp: 'La Liga', ita: 'Serie A', ger: 'Bundesliga', fra: 'Ligue 1' };

/** t() that falls back to a plain text when the key is missing. */
function tOr(key, fallback, vars) {
  const s = t(key, vars);
  return s === key ? fallback : s;
}

export const teamName = (data, id) => data.teamById?.get(id)?.name ?? id;
export const playerName = (data, id) => data.playerById?.get(id)?.name ?? id;

/** The category sentence shown on a solved band, e.g. 'Played for Los Angeles Lakers'. */
export function categoryLabel(data, group) {
  const { kind, arg } = group;
  switch (kind) {
    case 'team': return t('connections.cat.team', { team: teamName(data, arg) });
    case 'both': {
      const [a, b] = arg.split('+');
      return t('connections.cat.both', { a: teamName(data, a), b: teamName(data, b) });
    }
    case 'nat': return t('connections.cat.nat', { country: countryName(arg, getLang()) });
    case 'pos': return t('connections.cat.pos', { pos: tOr(`connections.pos.${arg}`, arg) });
    case 'sport': return t('connections.cat.sport', { sport: tOr(`connections.sport.${arg}`, capitalize(arg.replace(/-/g, ' '))) });
    case 'decade': return t('connections.cat.decade', { y: arg });
    case 'league': return t('connections.cat.league', { league: LEAGUE_NAMES[arg] ?? arg.toUpperCase() });
    case 'region': return t('connections.cat.league', { league: arg.toUpperCase() });
    case 'edition': {
      const e = data.extra?.editions?.get(arg);
      return t('connections.cat.edition', { games: e ? `${e.city} ${e.year}` : arg });
    }
    case 'honour': return tOr(`connections.honour.${arg}`, arg);
    default: return arg;
  }
}

function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

/** 'Level 2 · Medium' */
export const levelTag = (level) => t('connections.levelTag', { n: level, name: t(`connections.level${level}`) });
