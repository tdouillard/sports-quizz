/* Team monogram (no crests or logos: they are trademarks). Rounded tile in the team's two colours with its short name.
   Countries (Olympics, nationality) use flag emoji built from the ISO code. */

import { el, setVars } from './dom.js';

export function teamBadge(team, { size = 'md' } = {}) {
  const [c1, c2] = team?.colours ?? ['#7d8896', '#ffffff'];
  const node = el('span', { class: `monogram monogram--${size}`, title: team?.name ?? '', 'aria-hidden': 'true' }, team?.short ?? '?');
  return setVars(node, { '--c1': c1, '--c2': c2 });
}

/* Flag images from flag-icons (MIT, vendor/flags/, `npm run flags`): Windows has no flag emoji. Historic codes without a
   file (su, dd, yu, cs) get a neutral chip with the code. */
const FLAG_DIR = new URL('../../vendor/flags/', import.meta.url);
const NO_FLAG = new Set(['su', 'dd', 'yu', 'cs', 'an']);

/**
 * Flag of an ISO code ('fr', 'gb-eng') as an <img class="flag"> Node, decorative (alt="").
 * Backward compatible with string use: inside a template string it converts to '' (show the country name next to it).
 * Returns '' without a DOM (Node tests) or for an empty code.
 */
export function flag(code) {
  if (!code || typeof document === 'undefined') return '';
  const c = String(code).toLowerCase();
  let node;
  if (NO_FLAG.has(c) || !/^[a-z]{2}(-[a-z]{3})?$/.test(c)) {
    node = el('span', { class: 'flag flag--code', 'aria-hidden': 'true' }, c.slice(0, 2).toUpperCase());
  } else {
    node = el('img', { class: 'flag', src: new URL(`${c}.svg`, FLAG_DIR).href, alt: '', width: 20, height: 15, loading: 'lazy', decoding: 'async' });
    node.addEventListener('error', () => node.replaceWith(el('span', { class: 'flag flag--code', 'aria-hidden': 'true' }, c.slice(0, 2).toUpperCase())), { once: true });
  }
  node.toString = () => '';
  return node;
}

/** Localised country name from an ISO code via Intl, with a few football subdivisions. */
const SUB = { 'gb-eng': { en: 'England', fr: 'Angleterre', de: 'England' }, 'gb-sct': { en: 'Scotland', fr: 'Écosse', de: 'Schottland' }, 'gb-wls': { en: 'Wales', fr: 'Pays de Galles', de: 'Wales' }, 'gb-nir': { en: 'Northern Ireland', fr: 'Irlande du Nord', de: 'Nordirland' } };
export function countryName(code, lang = 'en') {
  if (!code) return '';
  if (SUB[code]) return SUB[code][lang] ?? SUB[code].en;
  try { return new Intl.DisplayNames([lang], { type: 'region' }).of(code.toUpperCase()) ?? code; } catch { return code.toUpperCase(); }
}
