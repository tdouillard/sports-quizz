/* Connections page: 16 names in a 4×4 grid, select four, submit. Solved groups appear as bands on top. */

import { bootGame } from '../../ui/shell.js';
import { el, setVars } from '../../ui/dom.js';
import { t } from '../../engine/i18n.js';
import { loadSport } from '../../engine/data.js';
import { loadProgress, saveProgress } from '../../engine/storage.js';
import { shuffle } from '../../engine/seed.js';
import { paintIcons } from '../../icons.js';
import { makePuzzle, initState, submitGuess, buildResult, isOver, GROUP_SIZE, MAX_MISTAKES } from './logic.js';
import { categoryLabel, levelTag, playerName } from './labels.js';
import './strings.js';

const GAME = 'connections';

/** Font size of a tile from the name length and its longest word (16 names must fit in 4 columns at 360 px). */
export function tileFontSize(name) {
  const longest = Math.max(0, ...String(name).split(/\s+/).map((w) => w.length));
  if (name.length > 17 || longest > 11) return '12px';
  if (name.length > 12 || longest > 9) return '13.5px';
  return '15px';
}

bootGame({
  id: GAME,
  async render(ctx) {
    const data = await loadSport(ctx.sport);
    const puzzle = makePuzzle(data, ctx.rng, ctx.sport);
    if (!puzzle) {
      ctx.root.append(el('div', { class: 'notice' }, el('span', { 'data-icon': 'alert' }),
        el('span', { class: 'notice__text' }, t('connections.notEnough'))));
      return;
    }

    // ----- state (daily progress is restored; practice starts fresh) -----
    const ids = new Set(puzzle.ids);
    const saved = ctx.mode === 'daily' ? loadProgress(GAME, ctx.sport, ctx.dateKey) : null;
    const valid = saved && Array.isArray(saved.order) && saved.order.length === ids.size
      && saved.order.every((id) => ids.has(id)) && Array.isArray(saved.solved) && Array.isArray(saved.guesses)
      && Number.isInteger(saved.mistakes);
    let state = valid ? { ...saved, lost: !!saved.lost } : initState(puzzle);
    const selected = [];
    let newest = null;      // group index just solved (animates once)
    let shakeIds = null;    // selection that was just wrong: shakes on the next paint only
    let shaking = new Set();

    const persist = () => { if (ctx.mode === 'daily') saveProgress(GAME, ctx.sport, ctx.dateKey, state); };
    const over = () => isOver(puzzle, state);

    // ----- DOM -----
    const bands = el('div', { class: 'conn-bands' });
    const grid = el('div', { class: 'conn-grid', role: 'group', 'aria-label': t('connections.gridLabel') });
    const status = el('p', { class: 'conn-status', role: 'status' });
    const mistakesText = el('span', { class: 'counter' });
    const dots = el('div', { class: 'conn-dots', 'aria-hidden': 'true' });
    const shuffleBtn = el('button', { class: 'btn', type: 'button' }, el('span', { 'data-icon': 'shuffle' }), t('connections.shuffle'));
    const deselectBtn = el('button', { class: 'btn btn--ghost', type: 'button' }, t('connections.deselect'));
    const submitBtn = el('button', { class: 'btn btn--primary', type: 'button' }, t('submit'));

    shuffleBtn.addEventListener('click', () => {
      if (over()) return;
      state = { ...state, order: shuffle(ctx.rng, state.order) };
      persist();
      paint();
    });
    deselectBtn.addEventListener('click', () => { selected.length = 0; sync(); });
    submitBtn.addEventListener('click', submit);

    ctx.root.append(
      el('div', { class: 'panel conn-board' }, bands, grid, status),
      el('div', { class: 'toolbar conn-meta' }, el('div', { class: 'conn-meta__left' }, mistakesText, dots),
        el('div', { class: 'conn-actions' }, shuffleBtn, deselectBtn, submitBtn)),
    );

    // ----- rendering -----
    function band(gi, missed = false) {
      const g = puzzle.groups[gi];
      return el('div', { class: `conn-band conn-band--${g.level}${missed ? ' conn-band--missed' : ''}${newest === gi ? ' is-new' : ''}` },
        el('div', { class: 'conn-band__head' },
          el('span', { class: 'conn-band__level' }, el('span', { 'data-icon': missed ? 'x' : 'check' }), levelTag(g.level)),
          missed ? el('span', { class: 'conn-band__tag' }, t('connections.missed')) : null),
        el('strong', { class: 'conn-band__label' }, categoryLabel(data, g)),
        el('span', { class: 'conn-band__names' }, g.ids.map((id) => playerName(data, id)).join(' · ')));
    }

    function tile(id) {
      const name = playerName(data, id);
      const btn = el('button', {
        class: `conn-tile${shaking.has(id) ? ' is-shake' : ''}`, type: 'button', 'data-id': id,
        'aria-pressed': String(selected.includes(id)), disabled: over() || null,
        onclick: () => toggle(id), onkeydown: onTileKey,
      }, el('span', { class: 'conn-tile__name' }, name));
      return setVars(btn, { '--conn-fs': tileFontSize(name) });
    }

    function paint() {
      const focusId = document.activeElement?.closest?.('.conn-tile')?.dataset?.id ?? null;
      const finished = over();
      shaking = new Set(shakeIds ?? []);
      shakeIds = null;
      const solvedGroups = [...state.solved].sort((a, b) => a - b);
      const missedGroups = finished && state.lost
        ? puzzle.groups.map((_, gi) => gi).filter((gi) => !state.solved.includes(gi)) : [];
      bands.replaceChildren(
        ...solvedGroups.map((gi) => band(gi)),
        ...missedGroups.map((gi) => band(gi, true)),
      );
      const solvedIds = new Set(state.solved.flatMap((gi) => puzzle.groups[gi].ids));
      const shown = finished ? [] : state.order.filter((id) => !solvedIds.has(id));
      grid.hidden = finished;
      grid.replaceChildren(...shown.map(tile));
      mistakesText.textContent = t('connections.mistakesLeft', { n: MAX_MISTAKES - state.mistakes });
      dots.replaceChildren(...Array.from({ length: MAX_MISTAKES }, (_, i) =>
        el('span', { class: `conn-dot${i < state.mistakes ? ' conn-dot--used' : ''}` })));
      grid.querySelectorAll('.conn-tile.is-shake').forEach((node) => {
        node.addEventListener('animationend', () => node.classList.remove('is-shake'), { once: true });
      });
      sync();
      paintIcons(bands);
      if (focusId && !finished) grid.querySelector(`[data-id="${focusId}"]`)?.focus();
      newest = null;
    }

    /** Cheap update after a selection change: no re-render, so focus stays where it is. */
    function sync() {
      grid.querySelectorAll('.conn-tile').forEach((node) => {
        node.setAttribute('aria-pressed', String(selected.includes(node.dataset.id)));
        node.disabled = over();
      });
      submitBtn.disabled = over() || selected.length !== GROUP_SIZE;
      deselectBtn.disabled = over() || selected.length === 0;
      shuffleBtn.disabled = over();
    }

    function setStatus(text, tone, icon) {
      status.hidden = false;
      status.className = `conn-status conn-status--${tone}`;
      status.replaceChildren(el('span', { 'data-icon': icon }), el('span', {}, text));
      paintIcons(status);
    }

    function toggle(id) {
      if (over()) return;
      const i = selected.indexOf(id);
      if (i >= 0) selected.splice(i, 1);
      else if (selected.length >= GROUP_SIZE) { setStatus(t('connections.limit'), 'warn', 'alert'); return; }
      else selected.push(id);
      sync();
    }

    function submit() {
      if (over()) return;
      if (selected.length !== GROUP_SIZE) { setStatus(t('connections.select4'), 'warn', 'alert'); return; }
      const picked = selected.slice();
      const r = submitGuess(puzzle, state, picked);
      if (r.outcome === 'ignored') return;
      state = r.state;
      if (r.outcome === 'correct') {
        selected.length = 0;
        newest = r.group;
        shakeIds = null;
        setStatus(t('connections.correct'), 'ok', 'check');
      } else {
        shakeIds = picked;
        if (r.outcome === 'one-away') setStatus(t('connections.oneAway'), 'warn', 'alert');
        else setStatus(t('connections.wrong'), 'bad', 'x');
      }
      persist();
      paint();
      if (over()) { shakeIds = null; finish(); }
    }

    /** Final result with the groups as the summary (also used when reopening a finished daily). */
    function resultFor() {
      const result = buildResult(puzzle, state, { puzzleNo: ctx.puzzleNo });
      const summary = el('div', { class: 'conn-summary' },
        el('h3', { class: 'conn-summary__title' }, t('connections.summary')),
        puzzle.groups.map((g) => el('div', { class: `conn-band conn-band--${g.level} conn-band--compact` },
          el('span', { class: 'conn-band__level' }, levelTag(g.level)),
          el('strong', { class: 'conn-band__label' }, categoryLabel(data, g)),
          el('span', { class: 'conn-band__names' }, g.ids.map((id) => playerName(data, id)).join(' · ')))));
      return { ...result, summary };
    }

    function finish() {
      ctx.finish(resultFor());
    }

    // ----- keyboard: arrows move between tiles of the grid -----
    function onTileKey(e) {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[e.key];
      if (step == null) return;
      const tiles = [...grid.querySelectorAll('.conn-tile')];
      const i = tiles.indexOf(e.currentTarget);
      const j = i + step;
      if (j < 0 || j >= tiles.length) return;
      if (Math.abs(step) === 1 && Math.floor(i / GROUP_SIZE) !== Math.floor(j / GROUP_SIZE)) return;
      e.preventDefault();
      tiles[j].focus();
    }

    // ----- start -----
    paint();
    status.hidden = true;
    if (valid && over()) ctx.showFinished(resultFor());
  },
});
