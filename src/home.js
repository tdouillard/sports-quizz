/* Home: sport chips + one card per game with today's status for the selected sport. */

import { paintIcons } from './icons.js';
import { t, tx, getLang } from './engine/i18n.js';
import { todayKey, weekKey } from './engine/seed.js';
import { getStats, loadProgress, getGlobalStreak, getPref, setPref } from './engine/storage.js';
import { SPORTS, GAMES } from './registry.js';
import { renderTopBar } from './ui/shell.js';
import { el, setVars } from './ui/dom.js';

document.documentElement.lang = getLang();
document.title = t('brand');
let sport = getPref('sport', 'all');

function statusBadge(game, sp) {
  const key = game.cadence === 'weekly' ? weekKey() : todayKey();
  const stats = getStats(game.id, sp);
  if (stats.lastDate === key) {
    return stats.lastWon
      ? el('span', { class: 'badge badge--ok' }, el('span', { 'data-icon': 'check' }), t('solved'))
      : el('span', { class: 'badge badge--bad' }, el('span', { 'data-icon': 'x' }), t('failed'));
  }
  if (loadProgress(game.id, sp, key)) return el('span', { class: 'badge badge--warn' }, el('span', { 'data-icon': 'clock' }), t('inProgress'));
  return el('span', { class: 'badge badge--neutral' }, el('span', { 'data-icon': 'minus' }), t('notPlayed'));
}

function card(game, i) {
  const sports = sport === 'all' ? game.sports : game.sports.filter((s) => s === sport);
  if (!sports.length) return null;
  const href = (sp) => `play/${game.id}/?sport=${sp}`;
  const node = el('article', { class: 'card game-card' },
    el('div', { class: 'game-card__head' },
      el('span', { class: 'icon-tile', 'data-icon': game.icon }),
      el('div', {},
        el('h3', { class: 'game-card__name' }, tx(game.name)),
        el('span', { class: 'tag' }, t(game.cadence === 'weekly' ? 'weekly' : 'daily')))),
    el('p', { class: 'game-card__desc' }, tx(game.desc)),
    el('div', { class: 'game-card__foot' },
      el('div', { class: 'game-card__badges' }, sport === 'all'
        ? sports.map((sp) => el('a', { class: 'chip', href: href(sp), 'data-sport': sp, title: tx(SPORTS.find((s) => s.id === sp).name) },
          el('span', { 'data-icon': SPORTS.find((s) => s.id === sp).icon }), tx(SPORTS.find((s) => s.id === sp).name)))
        : statusBadge(game, sport)),
      sport === 'all' ? null : el('a', { class: 'btn btn--primary btn--sm', href: href(sport) }, el('span', { 'data-icon': 'play' }), t('play'))));
  return setVars(node, { '--i': String(i) });
}

function render() {
  document.body.dataset.sport = sport === 'all' ? '' : sport;
  const streak = getGlobalStreak(todayKey());
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': t('sport') },
    [{ id: 'all', icon: 'trophy', name: { en: t('allSports') } }, ...SPORTS].map((s) => {
      const b = el('button', { class: 'chip', type: 'button', 'aria-pressed': String(s.id === sport), 'data-sport': s.id === 'all' ? null : s.id },
        el('span', { 'data-icon': s.icon }), tx(s.name));
      b.addEventListener('click', () => { sport = s.id; setPref('sport', s.id === 'all' ? null : s.id); render(); });
      return b;
    }));
  const page = el('main', { class: 'page' },
    el('div', { class: 'home-head' },
      el('div', {},
        el('h1', { class: 'page__title' }, t('today')),
        el('p', { class: 'page__lead' }, new Date().toLocaleDateString(getLang(), { weekday: 'long', day: 'numeric', month: 'long' }))),
      streak ? el('span', { class: 'badge badge--warn' }, el('span', { 'data-icon': 'flame' }), t('streak', { n: streak })) : null),
    chips,
    el('section', { class: 'games' }, GAMES.map(card)));
  document.body.replaceChildren(renderTopBar({ homeHref: './' }), page, el('footer', { class: 'foot' }, t('credits')));
  paintIcons(document.body);
}

render();
