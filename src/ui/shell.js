/* Page shell shared by every game page: top bar (brand, theme, language), sport chips, Daily/Practice switch,
   and the game lifecycle (bootGame). See docs/GAME-API.md for the contract. */

import { paintIcons, iconSvg } from '../icons.js';
import { t, tx, getLang, setLang, applyI18n, LANGUAGES } from '../engine/i18n.js';
import { rngFor, todayKey, weekKey, dayNumber } from '../engine/seed.js';
import { recordDaily, markPlayedToday, getStats, getPref, setPref } from '../engine/storage.js';
import { SPORTS, gameById } from '../registry.js';
import { showResult } from './result.js';
import { showNotice, hideNotice } from './notice.js';
import { watchDay } from './day-watch.js';
import { el } from './dom.js';
import { sportDecor } from '../home/art.js';
import { initDropdowns } from '../../vendor/pebble/dropdown.js';

let dropdownsReady = false; // initDropdowns() runs once per page: it also enhances selects added later

export function currentTheme() { return document.documentElement.getAttribute('data-theme') || 'light'; }
function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem('dg.theme', theme); } catch { /* blocked */ }
}

/** Top bar: brand (link home), optional title, language select, theme toggle. `homeHref` is relative to the page. */
export function renderTopBar({ homeHref = './', title } = {}) {
  const themeBtn = el('button', { class: 'btn btn--icon', type: 'button', 'aria-label': t('theme') });
  const paintTheme = () => { themeBtn.innerHTML = iconSvg(currentTheme() === 'dark' ? 'sun' : 'moon'); };
  paintTheme();
  themeBtn.addEventListener('click', () => { setTheme(currentTheme() === 'dark' ? 'light' : 'dark'); paintTheme(); });

  // a Pebble dropdown (rounded list, themed) instead of the browser's native list; the select keeps the value
  const langSel = el('select', { class: 'pb-select', 'aria-label': t('lang') },
    LANGUAGES.map((l) => el('option', { value: l, selected: l === getLang() || undefined }, l.toUpperCase())));
  if (!dropdownsReady) { initDropdowns(); dropdownsReady = true; }
  langSel.addEventListener('change', () => { setLang(langSel.value); location.reload(); });

  return el('header', { class: 'top' }, el('div', { class: 'top__inner' },
    el('a', { class: 'brand', href: homeHref },
      el('span', { class: 'icon-tile brand__mark', 'data-icon': 'trophy' }),
      el('span', { class: 'brand__name' }, t('brand'))),
    title ? el('span', { class: 'top__title' }, title) : null,
    el('div', { class: 'top__tools' }, langSel, themeBtn)));
}

function readParams(game) {
  const q = new URLSearchParams(location.search);
  let sport = q.get('sport') || getPref('sport', null);
  if (!game.sports.includes(sport)) sport = game.sports[0];
  const mode = q.get('mode') === 'practice' ? 'practice' : 'daily';
  return { sport, mode, seed: q.get('seed') };
}
function writeParams({ sport, mode, seed }) {
  const q = new URLSearchParams();
  q.set('sport', sport);
  const data = new URLSearchParams(location.search).get('data');
  if (data) q.set('data', data);
  if (mode === 'practice') { q.set('mode', 'practice'); if (seed) q.set('seed', seed); }
  history.replaceState(null, '', `${location.pathname}?${q}`);
}

/**
 * Boots a game page. spec: { id, render(ctx) } where render may be async and may return a cleanup function.
 * ctx = { root, sport, mode, dateKey, puzzleNo, rng, seed, finish(result), newPractice(), setStatus(text) }.
 */
export function bootGame(spec) {
  const game = gameById(spec.id);
  document.documentElement.lang = getLang();
  document.title = `${tx(game.name)} · ${t('brand')}`;
  const body = document.body;
  body.replaceChildren();
  const bg = el('div', { class: 'game-bg surface', 'aria-hidden': 'true' });
  body.append(bg, renderTopBar({ homeHref: '../../', title: null }));

  const page = el('main', { class: 'page page--game' });
  const head = el('div', { class: 'game-head' });
  const root = el('section', { class: 'game' });
  page.append(head, root);
  body.append(page, el('footer', { class: 'foot' }, t('credits')));
  paintIcons(body);

  let state = readParams(game);
  let cleanup = null;
  let stopDayWatch = null; // daily only: tells the player when the UTC day (or week) has changed under an open puzzle

  function renderHead() {
    const sportChips = el('div', { class: 'chips', role: 'group', 'aria-label': t('sport') },
      SPORTS.filter((s) => game.sports.includes(s.id)).map((s) => {
        const b = el('button', { class: 'chip', type: 'button', 'aria-pressed': String(s.id === state.sport), 'data-sport': s.id },
          el('span', { 'data-icon': s.icon }), tx(s.name));
        b.addEventListener('click', () => { if (s.id !== state.sport) { state = { ...state, sport: s.id, seed: null }; setPref('sport', s.id); start(); } });
        return b;
      }));
    const modeChips = el('div', { class: 'chips chips--mode', role: 'group', 'aria-label': t('mode') },
      ['daily', 'practice'].map((m) => {
        const label = m === 'daily' ? t(game.cadence === 'weekly' ? 'weekly' : 'daily') : t('practice');
        const b = el('button', { class: 'chip', type: 'button', 'aria-pressed': String(m === state.mode) }, label);
        b.addEventListener('click', () => { if (m !== state.mode) { state = { ...state, mode: m, seed: null }; start(); } });
        return b;
      }));
    head.replaceChildren(...[
      el('div', { class: 'game-head__title' },
        el('span', { class: 'icon-tile', 'data-icon': game.icon }),
        el('div', {},
          el('h1', { class: 'page__title' }, tx(game.name)),
          el('p', { class: 'page__lead' }, tx(game.desc)))),
      el('div', { class: 'game-head__controls' }, sportChips, modeChips),
      state.mode === 'practice' ? el('p', { class: 'hint' }, t('practiceNote')) : null,
    ].filter(Boolean));
    paintIcons(head);
  }

  async function start() {
    if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
    cleanup = null;
    stopDayWatch?.();
    stopDayWatch = null;
    hideNotice('new-day');
    const weekly = game.cadence === 'weekly';
    const dateKey = weekly ? weekKey() : todayKey();
    if (state.mode === 'daily') {
      // the puzzle in progress is kept; the player is offered the new one (Play it → start() again)
      stopDayWatch = watchDay({
        dateKey,
        currentKey: weekly ? weekKey : todayKey,
        onNewDay: () => showNotice({ id: 'new-day', text: t('newDay.text'), action: t('newDay.action'), onAction: start }),
      });
    }
    if (state.mode === 'practice' && !state.seed) state.seed = String(Math.floor(Math.random() * 1e9));
    const { rng, seed } = rngFor({ game: game.id, sport: state.sport, mode: state.mode, seed: state.seed });
    writeParams(state);
    body.dataset.sport = state.sport;
    bg.dataset.sport = state.sport;
    bg.replaceChildren(sportDecor(state.sport));
    renderHead();
    root.replaceChildren(el('div', { class: 'loading' }, el('div', { class: 'spinner' }), t('loading')));

    let finished = false;
    const ctx = {
      root, sport: state.sport, mode: state.mode, dateKey, seed,
      puzzleNo: weekly ? dateKey : dayNumber(), rng, game,
      /** result: { won, score?, numeric?, higherIsBetter?, answer?, summary?: Node, shareText?: string } */
      finish(result) {
        if (finished) return;
        finished = true;
        let stats = null;
        if (state.mode === 'daily') {
          stats = recordDaily(game.id, state.sport, dateKey, result);
          markPlayedToday(todayKey());
        }
        showResult({ game, sport: state.sport, mode: state.mode, result, stats, weekly, onNew: ctx.newPractice });
      },
      /** Show the result again (e.g. on reload of a finished daily), without recording it. */
      showFinished(result) {
        finished = true;
        showResult({ game, sport: state.sport, mode: state.mode, result, stats: getStats(game.id, state.sport), weekly, onNew: ctx.newPractice });
      },
      newPractice() { state = { ...state, mode: 'practice', seed: null }; start(); },
    };
    try {
      root.replaceChildren();
      cleanup = await spec.render(ctx);
      paintIcons(root);
      applyI18n(root);
    } catch (err) {
      console.error(err);
      const retry = el('button', { class: 'btn', type: 'button' }, t('retry'));
      retry.addEventListener('click', start);
      root.replaceChildren(el('div', { class: 'notice' }, el('span', { 'data-icon': 'alert' }), el('span', { class: 'notice__text' }, t('loadError')), retry));
      paintIcons(root);
    }
  }

  start();
}
