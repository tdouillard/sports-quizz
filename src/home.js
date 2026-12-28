/* Home: illustrated sport tabs (each with a progress ring), a hero with today's count and the next game,
   one card per game for the selected sport, and the all-sports games in their own section below.
   Art: src/home/art.js. Styles: styles/home.css + home-art.css. */

import { paintIcons } from './icons.js';
import { t, tx, getLang } from './engine/i18n.js';
import { todayKey, weekKey, dayNumber, msToNextDay } from './engine/seed.js';
import { getStats, loadProgress, getGlobalStreak, getPref, setPref } from './engine/storage.js';
import { SPORTS, GAMES, ALL_SPORTS, isAllSports } from './registry.js';
import { renderTopBar } from './ui/shell.js';
import { el, setVars } from './ui/dom.js';
import { gameArt, sportDecor } from './home/art.js';

const FINISHED = ['won', 'lost'];
const MOOD = { nba: 'moodNba', football: 'moodFootball', olympics: 'moodOlympics', lol: 'moodLol' };

document.documentElement.lang = getLang();
document.title = t('brand');

let sport = getPref('sport', null);
if (!SPORTS.some((s) => s.id === sport)) sport = SPORTS[0].id;

let clock = null; // countdown interval; cleared on every render
let renderedDay = null;

/** Status of one game for one sport: today's result (this week's for weekly games), or in progress, or new. */
function statusOf(game, sp) {
  const key = game.cadence === 'weekly' ? weekKey() : todayKey();
  const stats = getStats(game.id, sp);
  if (stats.lastDate === key) return { s: stats.lastWon ? 'won' : 'lost', score: stats.lastScore ?? null };
  if (loadProgress(game.id, sp, key)) return { s: 'progress', score: null };
  return { s: 'new', score: null };
}

/** One row per game that has this sport: { game, s, score }. All-sports games never match a sport id. */
function rowsFor(sp) {
  return GAMES.filter((g) => g.sports.includes(sp)).map((game) => ({ game, ...statusOf(game, sp) }));
}

/** One row per all-sports game (stats key 'all'). Kept apart from rowsFor(): the rings and the hero never count them. */
function allSportsRows() {
  return GAMES.filter(isAllSports).map((game) => ({ game, ...statusOf(game, ALL_SPORTS) }));
}

/** Plain text of a status, used in the stamp and in the card's accessible name. */
function statusText({ s, score }) {
  if (s === 'new') return t('newGame');
  if (s === 'progress') return t('inProgress');
  return String(score ?? t(s === 'won' ? 'solved' : 'failed'));
}

function stamp(row) {
  if (row.s === 'new') return el('span', { class: 'stamp stamp--new' }, t('newGame'));
  if (row.s === 'progress') return el('span', { class: 'stamp stamp--progress' }, el('span', { 'data-icon': 'clock' }), t('inProgress'));
  return el('span', { class: `stamp stamp--${row.s}` }, el('span', { 'data-icon': row.s === 'won' ? 'check' : 'x' }), statusText(row));
}

/** One game card for sport `sp` (the selected sport, or ALL_SPORTS for an all-sports game, which has no sport parameter). */
function gameCard(row, i, sp = sport) {
  const { game, s } = row;
  const name = tx(game.name);
  const finished = FINISHED.includes(s);
  const weekly = game.cadence === 'weekly';
  const art = el('div', { class: 'g__art surface', 'data-sport': sp },
    gameArt(game.id, sp),
    stamp(row),
    finished ? el('span', { class: 'big-check', 'data-icon': s === 'won' ? 'check' : 'x' }) : null);
  const card = el('a', {
    class: weekly ? 'g g--wide' : 'g',
    href: sp === ALL_SPORTS ? `play/${game.id}/` : `play/${game.id}/?sport=${sp}`,
    'data-s': s,
    'data-sport': sp,
    title: tx(game.desc),
    'aria-label': `${name}: ${statusText(row)}`,
  },
    art,
    el('div', { class: 'g__foot' },
      el('div', {},
        el('div', { class: 'g__name' }, name),
        el('div', { class: 'g__sub' }, el('span', { 'data-icon': 'clock' }), t('minutes', { n: game.mins }),
          weekly ? ` · ${t('weekly').toLowerCase()}` : '')),
      el('span', { class: 'g__play', 'data-icon': finished ? 'eye' : 'play' })));
  return setVars(card, { '--i': String(i) });
}

function sportTab(s, rows) {
  const selected = s.id === sport;
  const done = rows.filter((r) => FINISHED.includes(r.s)).length;
  const ring = setVars(el('span', { class: 'ring' }, `${done}/${rows.length}`),
    { '--p': String(rows.length ? (done / rows.length) * 100 : 0) });
  const tab = el('button', {
    class: 'tab surface', type: 'button', role: 'tab', 'data-sport': s.id,
    'aria-selected': String(selected), tabindex: selected ? '0' : '-1',
  },
    sportDecor(s.id),
    el('span', { class: 'tab__icon', 'data-icon': s.icon }),
    el('strong', {}, tx(s.name)),
    ring);
  tab.addEventListener('click', () => choose(s.id));
  return tab;
}

/** Keeps the countdown to the next UTC day current (every 30 s). Re-renders when the day changes. */
function startClock(node) {
  const tick = () => {
    if (todayKey() !== renderedDay) { render(); return; }
    const s = Math.floor(msToNextDay() / 1000);
    node.textContent = `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
  };
  tick();
  clock = setInterval(tick, 30000);
}

function hero(rows) {
  const left = rows.length - rows.filter((r) => FINISHED.includes(r.s)).length;
  const streak = getGlobalStreak(todayKey());
  const next = rows.find((r) => r.s === 'progress') || rows.find((r) => r.s === 'new');
  const countdown = el('b', { class: 'hero__cd' });
  const node = el('section', { class: 'hero surface', 'data-sport': sport },
    sportDecor(sport),
    el('div', { class: 'hero__big' }, String(left)),
    el('div', {},
      el('div', { class: 'hero__lbl' }, left ? t('gamesLeft') : t('allDone')),
      el('div', { class: 'chipline' },
        streak ? el('span', { class: 'flame' }, el('span', { 'data-icon': 'flame' }), t('streak', { n: streak })) : null,
        el('span', {}, el('span', { 'data-icon': 'clock' }), countdown),
        el('span', {}, `#${dayNumber()}`))),
    next ? el('a', { class: 'cta', href: `play/${next.game.id}/?sport=${sport}`, 'aria-label': `${t('playNext')}: ${tx(next.game.name)}` },
      el('span', { class: 'cta__ic', 'data-icon': 'play' }),
      el('span', {}, el('small', {}, t(MOOD[sport])), tx(next.game.name))) : null);
  startClock(countdown);
  return node;
}

/** The all-sports games: their own section under the sport's games, the same under every sport tab. */
function allSportsSection() {
  const rows = allSportsRows();
  if (!rows.length) return null;
  return el('section', { class: 'all-games', 'aria-labelledby': 'all-games-title' },
    el('h2', { class: 'all-games__title', id: 'all-games-title' }, t('allSports')),
    el('div', { class: rows.length === 1 ? 'games games--solo' : 'games' },
      rows.map((row, i) => gameCard(row, i, ALL_SPORTS))));
}

function choose(id, { focus = false } = {}) {
  if (id === sport) return;
  sport = id;
  setPref('sport', id);
  render({ focusTab: focus });
}

/** Arrow keys (and Home/End) move between the sport tabs and select the tab reached. */
function onTabKey(e) {
  const n = SPORTS.length;
  const i = SPORTS.findIndex((s) => s.id === sport);
  let next;
  if (e.key === 'ArrowRight') next = (i + 1) % n;
  else if (e.key === 'ArrowLeft') next = (i - 1 + n) % n;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = n - 1;
  else return;
  e.preventDefault();
  choose(SPORTS[next].id, { focus: true });
}

let renderLater = false; // a render asked for while the "What's new" panel is open: it waits for the panel to close

function render({ focusTab = false } = {}) {
  // The panel is in <body>: re-rendering the page would close it under the reader.
  if (document.querySelector('.hub-changelog-backdrop')) { renderLater = true; return; }
  clearInterval(clock);
  renderedDay = todayKey();
  document.body.dataset.sport = sport;

  const all = SPORTS.map((s) => ({ s, rows: rowsFor(s.id) }));
  const tabs = el('nav', { class: 'tabs', role: 'tablist', 'aria-label': t('sport') },
    all.map(({ s, rows }) => sportTab(s, rows)));
  tabs.addEventListener('keydown', onTabKey);

  const rows = all.find((x) => x.s.id === sport).rows;
  const page = el('main', { class: 'page home' },
    el('h1', { class: 'sr-only' }, t('today')),
    tabs,
    hero(rows),
    el('section', { class: 'games' }, rows.map((row, i) => gameCard(row, i))),
    allSportsSection());

  document.body.replaceChildren(renderTopBar({ homeHref: './' }), page, el('footer', { class: 'foot' }, t('credits')),
    ...document.querySelectorAll('.app-notice'));
  paintIcons(document.body);
  if (focusTab) document.querySelector(`[role="tab"][data-sport="${sport}"]`)?.focus();
}

// Back on the page (visible again, or restored from the back/forward cache): render at once, so a new day, finished
// games and the streak are current. One listener pair for the whole page, not one per render.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') render(); });
window.addEventListener('pageshow', (e) => { if (e.persisted) render(); });
document.addEventListener('hub-changelog-close', () => { if (renderLater) { renderLater = false; render(); } });

render();
