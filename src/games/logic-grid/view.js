/* Logic grid board: DOM, tap / keyboard / pointer-drag interaction. No game rules here (see logic.js); the view
   reports intents through `handlers` and is re-rendered from the state it is given. No inline styles (CSP). */

import { el, setVars } from '../../ui/dom.js';
import { teamBadge } from '../../ui/badge.js';
import { paintIcons } from '../../icons.js';
import { t } from '../../engine/i18n.js';
import { cellName } from './clues.js';

const DRAG_THRESHOLD = 6;

export function createBoard({ root, puzzle, info, clue, handlers }) {
  const { rows, cols } = puzzle;
  const N = rows * cols;
  let state = null;
  let view = { finished: false, checksLeft: 0, placed: 0 };
  let selectedId = null;
  let drag = null;
  let dragJustEnded = false;
  let over = null;

  const status = el('p', { class: 'lg-status', 'aria-live': 'polite' });
  const timer = el('span', { class: 'lg-timer', 'aria-live': 'off' }, '0:00');
  const counter = el('span', { class: 'counter' });
  const checkBtn = el('button', { class: 'btn', type: 'button' });
  const hintBtn = el('button', { class: 'btn', type: 'button' });
  const giveBtn = el('button', { class: 'btn btn--ghost', type: 'button' });
  checkBtn.addEventListener('click', () => handlers.check());
  hintBtn.addEventListener('click', () => handlers.hint());
  giveBtn.addEventListener('click', () => handlers.giveUp());

  const board = el('div', { class: 'lg-board', role: 'group', 'aria-label': t('logic-grid.board') });
  setVars(board, { '--lg-cols': String(cols) });
  const trayEl = el('div', { class: 'lg-tray', role: 'list', 'aria-label': t('logic-grid.tray') });
  const trayTitle = el('h2', { class: 'lg-tray__title' });
  const help = el('p', { class: 'hint' }, t('logic-grid.help'));

  root.replaceChildren(
    el('div', { class: 'lg-bar' },
      el('div', { class: 'lg-actions' }, checkBtn, hintBtn, giveBtn),
      el('div', { class: 'lg-meta' }, counter, timer)),
    status,
    el('div', { class: 'lg-board-wrap' }, board),
    el('section', { class: 'lg-trayset' }, trayTitle, trayEl),
    help,
  );
  paintIcons(root);

  /* ---------- rendering ---------- */

  function tileContent(id, { placed, locked }) {
    const team = info(id);
    const txt = clue(id);
    const clueNode = txt
      ? el('p', { class: 'lg-clue', title: placed ? txt : null }, txt)
      : el('p', { class: 'lg-clue lg-clue--none' }, t('logic-grid.noClue'));
    return [
      el('div', { class: 'lg-tile__head' },
        teamBadge(team, { size: 'sm' }),
        el('strong', { class: 'lg-tile__name' }, team.name),
        locked ? el('span', { class: 'lg-lock', 'data-icon': 'lock', title: t('logic-grid.locked') }) : null),
      clueNode,
    ];
  }

  function cellNode(i) {
    const id = state.cells[i];
    const locked = state.locked[i];
    const label = cellName(i, cols);
    const body = id
      ? el('div', { class: 'lg-tile lg-tile--placed' }, tileContent(id, { placed: true, locked }))
      : el('span', { class: 'lg-cell__empty' }, t('logic-grid.emptyCell'));
    const cls = ['lg-cell'];
    if (id) cls.push('lg-cell--filled');
    if (locked) cls.push('lg-cell--locked');
    if (view.revealed && !locked) cls.push('lg-cell--revealed');
    return el('div', {
      class: cls.join(' '),
      role: 'button',
      tabindex: view.finished ? -1 : 0,
      'data-cell': i,
      'aria-label': id
        ? t('logic-grid.cellLabel', { cell: label, team: info(id).name })
        : t('logic-grid.cellEmpty', { cell: label }),
      'aria-disabled': view.finished || locked ? 'true' : null,
    },
    el('span', { class: 'lg-cell__label' }, label),
    el('span', { class: 'lg-cell__body' }, body));
  }

  function trayTile(id) {
    const selected = selectedId === id;
    return el('div', {
      class: `lg-tile lg-tile--tray${selected ? ' lg-tile--selected' : ''}`,
      role: 'listitem',
      tabindex: view.finished ? -1 : 0,
      'data-team': id,
      'aria-pressed': String(selected),
      'aria-label': info(id).name,
    }, tileContent(id, { placed: false, locked: false }));
  }

  function render() {
    const focusKey = document.activeElement?.dataset?.cell != null ? `c${document.activeElement.dataset.cell}`
      : document.activeElement?.dataset?.team ? `t${document.activeElement.dataset.team}` : null;
    board.replaceChildren(...Array.from({ length: N }, (_, i) => cellNode(i)));
    trayEl.replaceChildren(...state.tray.map(trayTile));
    trayTitle.textContent = t('logic-grid.trayTitle', { n: state.tray.length });
    counter.textContent = t('logic-grid.placed', { n: view.placed, total: N });
    checkBtn.textContent = `${t('logic-grid.check')} (${t('logic-grid.checksLeft', { n: view.checksLeft })})`;
    checkBtn.disabled = view.finished || view.checksLeft <= 0;
    hintBtn.textContent = t('logic-grid.hint');
    hintBtn.disabled = view.finished;
    giveBtn.textContent = t('logic-grid.giveUp');
    giveBtn.disabled = view.finished;
    root.classList.toggle('lg-finished', view.finished);
    paintIcons(root);
    if (focusKey) {
      const node = focusKey[0] === 'c'
        ? board.querySelector(`[data-cell="${focusKey.slice(1)}"]`)
        : trayEl.querySelector(`[data-team="${focusKey.slice(1)}"]`);
      node?.focus({ preventScroll: true });
    }
  }

  /* ---------- intents ---------- */

  function act(i) {
    if (view.finished) return;
    if (state.locked[i]) { status.textContent = t('logic-grid.locked'); return; }
    if (selectedId) {
      const id = selectedId;
      selectedId = null;
      handlers.place(id, i);
      return;
    }
    if (state.cells[i]) { handlers.returnTile(i); return; }
    status.textContent = t('logic-grid.pickFirst');
  }

  function pickTray(id) {
    if (view.finished) return;
    selectedId = selectedId === id ? null : id;
    status.textContent = selectedId ? t('logic-grid.selected', { team: info(id).name }) : '';
    render();
  }

  board.addEventListener('click', (e) => {
    if (dragJustEnded) { dragJustEnded = false; return; }
    const cell = e.target.closest?.('[data-cell]');
    if (cell) act(Number(cell.dataset.cell));
  });
  trayEl.addEventListener('click', (e) => {
    if (dragJustEnded) { dragJustEnded = false; return; }
    const tile = e.target.closest?.('[data-team]');
    if (tile) pickTray(tile.dataset.team);
  });
  const onKey = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const cell = e.target.closest?.('[data-cell]');
    const tile = e.target.closest?.('[data-team]');
    if (!cell && !tile) return;
    e.preventDefault();
    if (cell) act(Number(cell.dataset.cell));
    else pickTray(tile.dataset.team);
  };
  board.addEventListener('keydown', onKey);
  trayEl.addEventListener('keydown', onKey);

  /* Pointer drag: from the tray or from a cell, onto a cell (place / move) or back to the tray. */
  let ghost = null;
  const moveGhost = (x, y) => setVars(ghost, { '--x': `${x - 40}px`, '--y': `${y - 20}px` });
  const hoverCell = (x, y) => {
    const node = document.elementFromPoint(x, y)?.closest?.('[data-cell]') ?? null;
    if (over && over !== node) over.classList.remove('lg-cell--over');
    over = node;
    over?.classList.add('lg-cell--over');
    return node;
  };
  function onDown(e) {
    if (view.finished || e.button > 0) return;
    dragJustEnded = false;
    const tile = e.target.closest?.('.lg-tray [data-team]');
    const cell = e.target.closest?.('[data-cell]');
    let src = null;
    if (tile) src = { id: tile.dataset.team, from: null };
    else if (cell && state.cells[Number(cell.dataset.cell)] && !state.locked[Number(cell.dataset.cell)]) {
      const i = Number(cell.dataset.cell);
      src = { id: state.cells[i], from: i };
    }
    if (!src) return;
    drag = { ...src, x0: e.clientX, y0: e.clientY, active: false };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }
  function onMove(e) {
    if (!drag) return;
    if (!drag.active) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < DRAG_THRESHOLD) return;
      drag.active = true;
      ghost = el('div', { class: 'lg-ghost', 'aria-hidden': 'true' }, tileContent(drag.id, { placed: false, locked: false }));
      document.body.append(ghost);
    }
    moveGhost(e.clientX, e.clientY);
    hoverCell(e.clientX, e.clientY);
  }
  function endDrag() {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    ghost?.remove();
    ghost = null;
    if (over) over.classList.remove('lg-cell--over');
    over = null;
  }
  function onUp(e) {
    if (!drag) return;
    const wasActive = drag.active;
    const src = drag;
    drag = null;
    endDrag();
    if (!wasActive) return;
    dragJustEnded = true;
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const cell = under?.closest?.('[data-cell]');
    if (cell) {
      const to = Number(cell.dataset.cell);
      if (src.from != null) { if (to !== src.from) handlers.move(src.from, to); }
      else handlers.place(src.id, to);
    } else if (under?.closest?.('.lg-tray') && src.from != null) {
      handlers.returnTile(src.from);
    }
    selectedId = null;
  }
  function onCancel() {
    drag = null;
    endDrag();
  }
  board.addEventListener('pointerdown', onDown);
  trayEl.addEventListener('pointerdown', onDown);

  return {
    /** Re-renders from a state. flags: { finished, revealed, placed, checksLeft } */
    update(nextState, flags = {}) {
      state = nextState;
      view = { finished: !!flags.finished, revealed: !!flags.revealed, placed: flags.placed ?? 0, checksLeft: flags.checksLeft ?? 0 };
      if (view.finished) selectedId = null;
      if (selectedId && state.tray.indexOf(selectedId) < 0) selectedId = null;
      render();
    },
    announce(msg) { status.textContent = msg || ''; },
    setTimer(text) { timer.textContent = text; },
    destroy() {
      endDrag();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    },
  };
}
