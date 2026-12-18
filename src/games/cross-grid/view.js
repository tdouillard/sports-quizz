/* Cross grid DOM: criteria headers, the 3×3 board, the summary and the guess dialog. No game rules here (see logic.js). */

import './strings.js';
import { el } from '../../ui/dom.js';
import { createSearch } from '../../ui/search.js';
import { teamBadge, flag, countryName } from '../../ui/badge.js';
import { t, getLang } from '../../engine/i18n.js';
import { paintIcons } from '../../icons.js';
import { cellRC } from './logic.js';

/** Resolves a criterion label (see criteria.js) to text in the current language. */
export function labelText(label) {
  if (!label) return '';
  if (label.text != null) return label.text;
  if (label.country) return countryName(label.country, getLang());
  if (label.key) {
    const vars = {};
    for (const [k, v] of Object.entries(label.vars ?? {})) vars[k] = labelText(v);
    return t(label.key, vars);
  }
  return '';
}

/** Search items for every player of the sport (names come from loadSport). */
export function buildItems(data) {
  return data.players.map((p) => {
    const cc = p.nationality?.[0];
    return {
      id: p.id,
      names: p.names,
      label: p.name,
      sub: cc ? `${flag(cc)} ${countryName(cc, getLang())}` : '',
      fame: p.fame ?? 0,
    };
  });
}

function visualNode(v) {
  if (!v) return null;
  switch (v.type) {
    case 'team': return teamBadge(v.team, { size: 'sm' });
    case 'flag': return el('span', { class: 'cg-flag', 'aria-hidden': 'true' }, flag(v.code));
    case 'icon': return el('span', { class: 'cg-head__icon', 'data-icon': v.icon, 'aria-hidden': 'true' });
    case 'text': return el('span', { class: 'tag cg-head__tag', 'aria-hidden': 'true' }, v.text);
    default: return null;
  }
}

function headNode(crit) {
  const text = labelText(crit.label);
  return el('div', { class: 'card cg-head', title: text },
    visualNode(crit.visual),
    el('span', { class: 'cg-head__label' }, text));
}

function cellNode({ puzzle, data, state, i, reveal, winning, onCell }) {
  const [r, c] = cellRC(i);
  const cell = state.cells[i];
  const where = t('cross-grid.cross', { a: labelText(puzzle.rows[r].label), b: labelText(puzzle.cols[c].label) });
  if (cell.pid) {
    const p = data.playerById.get(cell.pid);
    const kids = [];
    if (state.mode === 'duo') kids.push(el('span', { class: 'cg-owner', 'aria-hidden': 'true' }, cell.owner === 'X' ? 'X' : 'O'));
    else kids.push(el('span', { class: 'cg-cell__check', 'data-icon': 'check', 'aria-hidden': 'true' }));
    kids.push(el('span', { class: 'cg-cell__name' }, p?.name ?? cell.pid));
    if (state.mode === 'solo') kids.push(el('span', { class: 'cg-cell__rare' }, t('cross-grid.rarity', { n: 100 - (p?.fame ?? 0) })));
    return el('button', {
      class: `cell cell--filled${state.mode === 'solo' ? ' cell--ok' : ''} cg-cell${winning ? ' cg-cell--win' : ''}`,
      type: 'button', disabled: true, 'aria-label': `${where}: ${p?.name ?? ''}`,
    }, kids);
  }
  const kids = [];
  if (cell.miss.length) {
    const names = cell.miss.map((id) => data.playerById.get(id)?.name ?? id).join(' · ');
    kids.push(el('span', { class: 'cg-cell__miss' }, el('span', { 'data-icon': 'x', 'aria-hidden': 'true' }), names));
  }
  if (reveal) {
    const names = puzzle.cells[i].top.map((id) => data.playerById.get(id)?.name ?? id).join(' · ');
    kids.push(el('span', { class: 'cg-cell__reveal' }, t('cross-grid.possible', { names })));
  } else if (!cell.miss.length) {
    kids.push(el('span', { class: 'cg-cell__plus', 'aria-hidden': 'true' }, '+'));
  }
  const btn = el('button', {
    class: `cell cg-cell cg-cell--open${reveal ? ' cg-cell--revealed' : ''}`, type: 'button',
    disabled: reveal || state.finished || undefined, 'aria-label': where,
  }, kids);
  btn.addEventListener('click', () => onCell(i));
  return btn;
}

/** The board: 4×4 CSS grid (corner, 3 column headers, then 3 rows of header + 3 cells). */
export function renderBoard({ puzzle, data, state, reveal = false, winLine = null, onCell }) {
  const win = new Set(winLine ?? []);
  const nodes = [el('div', { class: 'cg-corner', 'aria-hidden': 'true' })];
  for (const col of puzzle.cols) nodes.push(headNode(col));
  for (let r = 0; r < 3; r++) {
    nodes.push(headNode(puzzle.rows[r]));
    for (let c = 0; c < 3; c++) {
      const i = r * 3 + c;
      nodes.push(cellNode({ puzzle, data, state, i, reveal, winning: win.has(i), onCell }));
    }
  }
  const board = el('div', { class: 'cg-board', role: 'group', 'aria-label': t('cross-grid.dialogTitle') }, nodes);
  paintIcons(board);
  return board;
}

/** Summary inside the result sheet: 3×3 check / cross marks (icons, not colour only). */
export function summaryNode(s) {
  return el('div', { class: 'cg-summary' },
    el('div', { class: 'cg-mini', role: 'img', 'aria-label': t('cross-grid.score', { n: s.filled, r: s.rarity }) },
      s.correct.map((ok) => el('span', { class: `cg-mini__c ${ok ? 'cg-mini__c--ok' : 'cg-mini__c--no'}`, 'data-icon': ok ? 'check' : 'x' }))),
    el('p', { class: 'cg-summary__score' }, t('cross-grid.score', { n: s.filled, r: s.rarity })));
}

/**
 * Guess sheet for one cell: search over all players (minus `exclude`), submit enabled after a pick.
 * onSubmit(playerId) runs after the sheet closes. Returns the dialog node.
 */
export function openGuessDialog({ rowCrit, colCrit, items, exclude, onSubmit }) {
  document.querySelector('dialog.cg-dialog')?.remove();
  let picked = null;
  const pickedNode = el('p', { class: 'cg-picked', 'aria-live': 'polite' }, t('cross-grid.noneYet'));
  const submit = el('button', { class: 'btn btn--primary', type: 'button', disabled: true }, t('submit'));
  const cancel = el('button', { class: 'btn btn--ghost', type: 'button' }, t('close'));
  const search = createSearch({
    items,
    exclude,
    onPick: (item) => {
      picked = item;
      pickedNode.textContent = t('cross-grid.selected', { name: item.label });
      submit.disabled = false;
    },
  });
  const dlg = el('dialog', { class: 'sheet cg-dialog', 'aria-labelledby': 'cg-dialog-title' },
    el('h2', { class: 'sheet__title', id: 'cg-dialog-title' }, t('cross-grid.dialogTitle')),
    el('p', { class: 'cg-dialog__cross' },
      t('cross-grid.cross', { a: labelText(rowCrit.label), b: labelText(colCrit.label) })),
    search.node,
    pickedNode,
    el('div', { class: 'sheet__actions' }, cancel, submit));
  submit.addEventListener('click', () => {
    if (!picked) return;
    const id = picked.id;
    dlg.close();
    onSubmit(id);
  });
  cancel.addEventListener('click', () => dlg.close());
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  search.focus();
  return dlg;
}
