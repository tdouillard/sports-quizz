/* Olympics pipeline configuration: which Wikipedia lists to read, sport slugs, and how historic / neutral
   IOC codes map onto national teams (year-aware, because the same three letters meant different NOCs). */

/** Wikipedia categories that hold the per-sport medallist lists (only pages in these are read). */
export const CATEGORIES = [
  { cat: 'Category:Lists of Summer Olympic medalists by sport', season: 'summer' },
  { cat: 'Category:Lists of Winter Olympic medalists by sport', season: 'winter' },
];

/** Pages of those categories that are not per-event medal lists. */
export const SKIP_PAGES = [
  /art competitions/i, /by class$/i, /by discipline$/i, /medal leaders/i, /multiple/i,
];

/** Wikipedia list title fragment → sport slug used in players.positions. */
export const SPORT_SLUG = {
  'archery': 'archery', 'athletics': 'athletics', 'badminton': 'badminton', 'baseball': 'baseball',
  'basketball': 'basketball', 'boxing': 'boxing', 'canoeing': 'canoeing', 'cycling': 'cycling',
  'diving': 'diving', 'equestrian events': 'equestrian', 'fencing': 'fencing', 'field hockey': 'field-hockey',
  'football': 'football', 'golf': 'golf', 'gymnastics': 'gymnastics', 'rhythmic gymnastics': 'rhythmic-gymnastics',
  'handball': 'handball', 'judo': 'judo', 'karate': 'karate', 'lacrosse': 'lacrosse',
  'modern pentathlon': 'modern-pentathlon', 'polo': 'polo', 'rowing': 'rowing', 'rugby': 'rugby',
  'rugby sevens': 'rugby', 'sailing': 'sailing', 'shooting': 'shooting', 'softball': 'softball',
  'swimming': 'swimming', 'artistic swimming': 'artistic-swimming', 'table tennis': 'table-tennis',
  'taekwondo': 'taekwondo', 'tennis': 'tennis', 'triathlon': 'triathlon', 'tug of war': 'tug-of-war',
  'volleyball': 'volleyball', 'water polo': 'water-polo', 'weightlifting': 'weightlifting',
  'freestyle wrestling': 'wrestling', 'Greco-Roman wrestling': 'wrestling',
  'alpine skiing': 'alpine-skiing', 'biathlon': 'biathlon', 'bobsleigh': 'bobsleigh',
  'cross-country skiing': 'cross-country-skiing', 'curling': 'curling', 'figure skating': 'figure-skating',
  'freestyle skiing': 'freestyle-skiing', 'ice hockey': 'ice-hockey', 'luge': 'luge',
  'Nordic combined': 'nordic-combined', 'short-track speed skating': 'short-track', 'skeleton': 'skeleton',
  'ski jumping': 'ski-jumping', 'snowboarding': 'snowboarding', 'speed skating': 'speed-skating',
};

/** Sports whose gold medallists are all kept in the pool (popular / famous events). */
export const POPULAR_SPORTS = new Set([
  'athletics', 'swimming', 'gymnastics', 'cycling', 'judo', 'tennis', 'basketball', 'football', 'boxing',
  'alpine-skiing', 'figure-skating', 'cross-country-skiing', 'biathlon', 'ski-jumping', 'speed-skating',
  'short-track', 'rowing', 'canoeing', 'fencing', 'wrestling', 'weightlifting', 'diving', 'sailing',
  'equestrian', 'triathlon', 'shooting', 'taekwondo', 'table-tennis', 'badminton', 'volleyball',
  'handball', 'water-polo', 'ice-hockey', 'snowboarding', 'freestyle-skiing',
]);

/**
 * IOC code as printed in a Games row → canonical team code (our team id is `oly-<code lowercase>`).
 * `year` disambiguates reused codes: ROC was the Republic of China (Taiwan) until 1976 and the Russian
 * Olympic Committee from 2020; GER was Germany, then West Germany (FRG) in 1968–1988, then Germany again.
 */
let ALIASES = new Map();
/** Alternative IOC codes → current code (from Wikipedia's "List of IOC country codes"), set by build.js. */
export function setAliases(map) { ALIASES = map; }

export function canonNoc(code, year) {
  const c = canonRaw(code, year);
  return ALIASES.get(c) ?? c;
}

function canonRaw(code, year) {
  switch (code) {
    case 'ROC': return year <= 1976 ? 'ROC' : 'RUS';
    case 'TWN': case 'RCF': return 'ROC';
    case 'OAR': case 'AIN': return 'RUS';
    case 'GER': return year >= 1968 && year <= 1988 ? 'FRG' : 'GER';
    case 'ALE': case 'ALL': return 'FRG';
    case 'GDR': case 'DDR': case 'ODE': return 'GDR';
    case 'SOV': return 'URS';
    case 'CZE': return year <= 1992 ? 'TCH' : 'CZE';
    case 'CZS': case 'CSV': case 'CSL': case 'CHE': return 'TCH';
    case 'JUG': case 'YUS': return 'YUG';
    case 'NET': case 'PBA': case 'NLD': case 'HOL': case 'OLA': return 'NED';
    default: return code;
  }
}

/**
 * Team metadata we cannot take from Wikidata's NOC items (historic states, neutral teams, display names).
 * `iso` follows the brief (historic states get the ISO code of their successor / brief-specified code).
 */
export const TEAM_OVERRIDES = {
  GBR: { name: 'Great Britain', short: 'GBR', iso: 'gb', aliases: ['Team GB', 'United Kingdom', 'Britain'] },
  RUS: { name: 'Russia', short: 'RUS', iso: 'ru', aliases: ['ROC', 'Russian Olympic Committee', 'OAR', 'AIN', 'Olympic Athletes from Russia', 'Individual Neutral Athletes', 'Team Russia'], tags: ['neutral-athletes-2018-2024'] },
  ROC: { name: 'Republic of China', short: 'ROC', iso: 'tw', aliases: ['Taiwan', 'Chinese Taipei (pre-1984)'], city: 'Taipei' },
  TPE: { name: 'Chinese Taipei', short: 'TPE', iso: 'tw', aliases: ['Taiwan'] },
  URS: { name: 'Soviet Union', short: 'URS', iso: 'su', aliases: ['USSR', 'Russia'] },
  EUN: { name: 'Unified Team', short: 'EUN', iso: 'su', aliases: ['Unified Team', 'Equipe Unifiee', 'CIS'] },
  EUA: { name: 'United Team of Germany', short: 'EUA', iso: 'de', aliases: ['Unified Team of Germany'] },
  FRG: { name: 'West Germany', short: 'FRG', iso: 'de', aliases: ['Federal Republic of Germany', 'West German'] },
  GDR: { name: 'East Germany', short: 'GDR', iso: 'dd', aliases: ['German Democratic Republic'] },
  GER: { name: 'Germany', short: 'GER', iso: 'de', aliases: ['Deutschland', 'German Empire'] },
  TCH: { name: 'Czechoslovakia', short: 'TCH', iso: 'cs', aliases: ['CSR'] },
  YUG: { name: 'Yugoslavia', short: 'YUG', iso: 'yu', aliases: ['Jugoslavia'] },
  SCG: { name: 'Serbia and Montenegro', short: 'SCG', iso: 'cs', aliases: ['Yugoslavia'] },
  BOH: { name: 'Bohemia', short: 'BOH', iso: 'cz', aliases: ['Czech Republic'] },
  IHO: { name: 'Dutch East Indies', short: 'IHO', iso: 'id', aliases: ['Indonesia'] },
  CEY: { name: 'Ceylon', short: 'CEY', iso: 'lk', aliases: ['Sri Lanka'] },
  HKG: { name: 'Hong Kong', short: 'HKG', iso: 'hk', aliases: ['China Hong Kong'], city: 'Hong Kong', qid: 'Q8646' },
  ANZ: { name: 'Australasia', short: 'ANZ', iso: 'au', aliases: ['New Zealand'] },
  NED: { name: 'Netherlands', short: 'NED', iso: 'nl', aliases: ['Holland', 'Netherlands'] },
};

/**
 * Country of the host city AT THE TIME of the Games, keyed by the country name printed in Wikipedia's host-city
 * table. Historic states use the codes of the brief: SFR Yugoslavia → yu (Sarajevo 1984), Soviet Union → su
 * (Moscow 1980), West Germany and Nazi/German states → de (Munich 1972, Berlin 1936).
 */
export const HOST_COUNTRY = {
  'Kingdom of Greece': 'gr', 'Greece': 'gr', 'French Third Republic': 'fr', 'France': 'fr',
  'United States': 'us', 'United Kingdom of Great Britain and Ireland': 'gb', 'United Kingdom': 'gb',
  'Sweden': 'se', 'German Empire': 'de', 'Nazi Germany': 'de', 'West Germany': 'de', 'Belgium': 'be',
  'Switzerland': 'ch', 'Netherlands': 'nl', 'Norway': 'no', 'Kingdom of Italy': 'it', 'Italy': 'it',
  'Australia': 'au', 'Austria': 'at', 'Empire of Japan': 'jp', 'Japan': 'jp', 'Mexico': 'mx',
  'Canada': 'ca', 'Soviet Union': 'su', 'SFR Yugoslavia': 'yu', 'South Korea': 'kr', 'Spain': 'es',
  'Finland': 'fi', 'Brazil': 'br', 'China': 'cn', 'Russia': 'ru',
};

/** Teams whose era has ended (the rest are active, if they still exist). */
export const DEFUNCT = new Set(['URS', 'EUN', 'EUA', 'FRG', 'GDR', 'TCH', 'YUG', 'SCG', 'BOH', 'IHO', 'ROC']);
