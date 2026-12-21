/* Logic grid board: cells (locked / found, a hint button with a count on found cells), the hint list and the guess sheet.
   Tap only (no drag and drop). No game rules here (see logic.js): the view reports intents through `handlers` and is
   re-rendered from the state it is given. No inline styles (CSP), no innerHTML. */

import { el, setVars } from '../../ui/dom.js';
import { teamBadge } from '../../ui/badge.js';
import { createSearch } from '../../ui/search.js';
import { paintIcons } from '../../icons.js';
import { t, tx } from '../../engine/i18n.js';
import { cellName } from './clues.js';
import { hintsOf } from './logic.js';
import { rosterGroups } from './roster.js';

export function createBoard({ root, puzzle, info, handlers }) {
  const { rows, cols, cells } = puzzle;
  const N = rows * cols;
  let state = null;
  let flags = { finished: false };
  let shown = []; // hints the player opened: [{ cell, index }] (index null = every hint of that cell)
  let lastPick = null; // cell of the guess sheet, to give focus back after it closes

  const status = el('p', { class: 'lg-status', 'aria-live': 'polite' });
  const found = el('span', { class: 'counter' });
  const mistakes = el('span', { class: 'counter lg-mistakes' });
  const timer = el('span', { class: 'lg-timer', 'aria-live': 'off' }, '0:00');
  const helpBtn = el('button', { class: 'btn btn--ghost', type: 'button' });
  const giveBtn = el('button', { class: 'btn btn--ghost', type: 'button' });
  // the grid's teams by conference / division (or league, region): a reference for the attribute hints
  const teamsBtn = el('button', { class: 'btn btn--ghost', type: 'button', 'aria-haspopup': 'dialog' },
    el('span', { 'data-icon': 'list', 'aria-hidden': 'true' }), t('logic-grid.teams'));
  teamsBtn.addEventListener('click', () => openTeams());
  helpBtn.addEventListener('click', () => handlers.help());
  giveBtn.addEventListener('click', () => handlers.giveUp());

  const board = el('div', { class: 'lg-board', role: 'group', 'aria-label': t('logic-grid.board') });
  setVars(board, { '--lg-cols': String(cols) });
  if (cols >= 5) board.classList.add('lg-board--dense'); // 5 columns (NBA 6 x 5): compact tiles on phones
  const hintTitle = el('h2', { class: 'lg-hints__title' });
  const hintList = el('ol', { class: 'lg-hintlist' });
  // used hints (every cell they mention is found) stay one tap away, collapsed; the open list is what to work on
  const usedSummary = el('summary', { class: 'lg-hints__usedsummary' });
  const usedList = el('ol', { class: 'lg-hintlist' });
  const usedBox = el('details', { class: 'lg-hints__used' }, usedSummary, usedList);
  const hintsPanel = el('section', { class: 'lg-hints panel' }, hintTitle, hintList, usedBox);

  const dialog = el('dialog', { class: 'sheet lg-picker', 'aria-labelledby': 'lg-picker-title' });
  dialog.addEventListener('close', () => {
    const cell = lastPick;
    if (cell != null) board.querySelector(`[data-guess="${cell}"]`)?.focus({ preventScroll: true });
  });
  const teamsDialog = el('dialog', { class: 'sheet lg-picker lg-teams', 'aria-labelledby': 'lg-teams-title' });
  teamsDialog.addEventListener('close', () => teamsBtn.focus({ preventScroll: true }));

  root.replaceChildren(
    el('div', { class: 'lg-bar' },
      el('div', { class: 'lg-meta' }, found, mistakes, timer),
      el('div', { class: 'lg-actions' }, teamsBtn, helpBtn, giveBtn)),
    status,
    el('div', { class: 'lg-layout' }, el('div', { class: 'lg-main' }, board), hintsPanel),
    el('p', { class: 'hint' }, t('logic-grid.help')),
    dialog,
    teamsDialog,
  );
  paintIcons(root);

  board.addEventListener('click', (e) => {
    const guessBtn = e.target.closest?.('[data-guess]');
    if (guessBtn) { openPicker(Number(guessBtn.dataset.guess)); return; }
    const hintBtn = e.target.closest?.('[data-hint]');
    if (hintBtn) showHints(Number(hintBtn.dataset.hint), null);
  });
  hintsPanel.addEventListener('click', (e) => {
    const item = e.target.closest?.('[data-hint-cell]');
    if (item) showHints(Number(item.dataset.hintCell), Number(item.dataset.hintIndex));
  });

  /* ---------- rendering ---------- */

  function cellNode(i, refs) {
    const label = cellName(i, cols);
    const isFound = state.revealed[i];
    const cls = ['lg-cell', isFound ? 'lg-cell--found' : 'lg-cell--locked'];
    if (refs.has(i)) cls.push('lg-cell--ref');
    if (shown.some((s) => s.cell === i)) cls.push('lg-cell--active');
    if (!isFound) {
      return el('div', { class: cls.join(' '), 'data-cell': i },
        el('span', { class: 'lg-cell__label' }, el('span', { 'data-icon': 'lock', 'aria-hidden': 'true' }), label),
        el('div', { class: 'lg-cell__body' },
          el('button', {
            class: 'lg-cell__guess', type: 'button', 'data-guess': i, disabled: flags.finished,
            'aria-label': t('logic-grid.cellLocked', { cell: label }),
          }, el('span', { class: 'lg-cell__q', 'aria-hidden': 'true' }, '?'), el('span', { class: 'lg-cell__cta' }, t('logic-grid.guess')))));
    }
    const team = info(cells[i]);
    const count = puzzle.clues[cells[i]]?.length ?? 0;
    return el('div', { class: cls.join(' '), 'data-cell': i },
      el('span', { class: 'lg-cell__label' }, el('span', { 'data-icon': 'check', 'aria-hidden': 'true' }), label),
      el('div', { class: 'lg-cell__body', title: team.name },
        teamBadge(team, { size: 'sm' }),
        el('strong', { class: 'lg-cell__name' }, team.nick)),
      count ? el('button', {
        class: 'lg-cell__hint', type: 'button', 'data-hint': i,
        'aria-label': t('logic-grid.hintAria', { cell: label, n: count }),
        'aria-pressed': String(shown.some((s) => s.cell === i)),
      },
      el('span', { 'data-icon': 'bulb', 'aria-hidden': 'true' }), el('span', { class: 'lg-cell__hintword' }, t('logic-grid.hintBtn')),
      count > 1 ? el('span', { class: 'lg-cell__count' }, String(count)) : null) : null);
  }

  function hintItem(h) {
    const open = shown.some((s) => s.cell === h.cell && (s.index === null || s.index === h.index));
    return el('li', { class: `lg-hint${h.validated ? ' lg-hint--done' : ''}` },
      el('button', {
        class: 'lg-hintitem', type: 'button', 'data-hint-cell': h.cell, 'data-hint-index': h.index,
        'aria-pressed': String(open), title: h.validated ? t('logic-grid.doneTitle') : null,
      },
      el('span', { class: 'lg-hintitem__cell' }, cellName(h.cell, cols)),
      el('span', { class: 'lg-hintitem__text' }, tx(h.text)),
      h.validated ? el('span', { class: 'badge badge--ok' }, el('span', { 'data-icon': 'check', 'aria-hidden': 'true' }), t('logic-grid.done')) : null));
  }

  /* Open hints (shown, not used up) in the list; used hints in the collapsed block below. */
  function renderHints(hints) {
    const open = hints.filter((h) => !h.validated);
    const used = hints.filter((h) => h.validated);
    hintTitle.textContent = t('logic-grid.hintsTitle', { n: open.length });
    if (open.length) hintList.replaceChildren(...open.map(hintItem));
    else hintList.replaceChildren(el('li', { class: 'hint lg-hintlist__empty' }, t('logic-grid.hintsEmpty')));
    usedList.replaceChildren(...used.map(hintItem));
    usedSummary.textContent = t('logic-grid.usedHints', { n: used.length });
    usedBox.hidden = used.length === 0;
  }

  function render() {
    const hints = hintsOf(state, puzzle);
    const refs = new Set(hints.filter((h) => shown.some((s) => s.cell === h.cell && (s.index === null || s.index === h.index)))
      .flatMap((h) => h.marks));
    board.replaceChildren(...Array.from({ length: N }, (_, i) => cellNode(i, refs)));
    renderHints(hints);
    found.textContent = t('logic-grid.found', { n: state.revealed.filter(Boolean).length, total: N });
    mistakes.textContent = t('logic-grid.mistakes', { n: state.mistakes });
    helpBtn.textContent = t('logic-grid.reveal');
    helpBtn.disabled = flags.finished;
    giveBtn.textContent = t('logic-grid.giveUp');
    giveBtn.disabled = flags.finished;
    root.classList.toggle('lg-finished', flags.finished);
    paintIcons(root);
  }

  /* ---------- intents ---------- */

  /** Shows the hints of a cell (index null) or one hint: their texts in the status line, their cells highlighted. */
  function showHints(cell, index) {
    const list = hintsOf(state, puzzle).filter((h) => h.cell === cell && (index == null || h.index === index));
    if (!list.length) return;
    shown = index == null ? [{ cell, index: null }] : [{ cell, index }];
    status.replaceChildren(...list.map((h) => el('span', { class: 'lg-status__line' },
      t('logic-grid.hintFrom', { cell: cellName(h.cell, cols), text: tx(h.text) }))));
    render();
  }

  /** The guess sheet: search and chips, limited to the teams not revealed yet. */
  function openPicker(cell) {
    if (flags.finished) return;
    lastPick = cell;
    const remaining = cells.filter((id, i) => !state.revealed[i]);
    const choose = (id) => { dialog.close(); handlers.guess(cell, id); };
    const items = remaining.map((id) => {
      const team = info(id);
      return { id, names: team.names, label: team.nick, sub: team.nick !== team.name ? team.name : null };
    });
    const search = createSearch({ items, placeholder: t('logic-grid.searchTeam'), onPick: (it) => choose(it.id) });
    const chips = remaining.map((id) => {
      const team = info(id);
      const chip = el('button', { class: 'chip lg-chipbtn', type: 'button', title: team.name },
        teamBadge(team, { size: 'sm' }), el('span', { class: 'lg-chipbtn__name' }, team.nick));
      chip.addEventListener('click', () => choose(id));
      return chip;
    });
    const cancel = el('button', { class: 'btn btn--ghost', type: 'button' }, t('logic-grid.cancel'));
    cancel.addEventListener('click', () => dialog.close());
    dialog.replaceChildren(
      el('h2', { class: 'sheet__title', id: 'lg-picker-title' }, t('logic-grid.pickerTitle', { cell: cellName(cell, cols) })),
      el('p', { class: 'sheet__body' }, t('logic-grid.pickerHelp')),
      search.node,
      el('div', { class: 'lg-chips', role: 'group', 'aria-label': t('logic-grid.remaining') }, chips),
      el('div', { class: 'sheet__actions' }, cancel),
    );
    paintIcons(dialog);
    dialog.showModal();
    search.focus();
  }

  /** The teams sheet: every team of the grid, grouped (roster.js); found ones carry their cell, hidden ones stay neutral. */
  function openTeams() {
    const cellOf = new Map(cells.map((id, i) => [id, i]));
    const recs = cells.map((id) => ({ id, ...info(id) }));
    const teamItem = (r) => {
      const c = cellOf.get(r.id);
      const isFound = state?.revealed[c];
      return el('li', { class: `lg-teams__team${isFound ? ' lg-teams__team--found' : ''}` },
        teamBadge(r, { size: 'sm' }),
        el('span', { class: 'lg-teams__name' }, el('strong', {}, r.nick), r.city ? el('span', { class: 'lg-teams__city' }, r.city) : null),
        isFound ? el('span', { class: 'badge badge--ok', title: t('logic-grid.teamFound', { cell: cellName(c, cols) }) },
          el('span', { 'data-icon': 'check', 'aria-hidden': 'true' }), cellName(c, cols)) : null);
    };
    const groups = rosterGroups(recs).map((g) => el('section', { class: 'lg-teams__group' },
      el('h3', { class: 'lg-teams__title' }, `${tx(g.label)} (${g.subs.reduce((n, s) => n + s.items.length, 0)})`),
      ...g.subs.map((s) => el('div', { class: 'lg-teams__sub' },
        s.label ? el('h4', { class: 'lg-teams__subtitle' }, tx(s.label)) : null,
        el('ul', { class: 'lg-teams__list' }, s.items.map(teamItem))))));
    const close = el('button', { class: 'btn btn--ghost', type: 'button' }, t('logic-grid.teamsClose'));
    close.addEventListener('click', () => teamsDialog.close());
    teamsDialog.replaceChildren(
      el('h2', { class: 'sheet__title', id: 'lg-teams-title' }, t('logic-grid.teamsTitle')),
      el('p', { class: 'sheet__body' }, t('logic-grid.teamsHelp')),
      el('div', { class: 'lg-teams__groups' }, groups),
      el('div', { class: 'sheet__actions' }, close),
    );
    paintIcons(teamsDialog);
    teamsDialog.showModal();
    close.focus();
  }

  function setFinished(f) {
    flags = { finished: !!f };
    if (flags.finished && dialog.open) dialog.close();
  }

  return {
    /** Re-renders from a state. flags: { finished } */
    update(nextState, nextFlags = {}) {
      state = nextState;
      setFinished(nextFlags.finished);
      render();
    },
    announce(msg) { status.textContent = msg || ''; },
    setTimer(text) { timer.textContent = text; },
    destroy() {
      if (dialog.open) dialog.close();
      if (teamsDialog.open) teamsDialog.close();
    },
  };
}
