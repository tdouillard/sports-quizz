/* Mystery player: guess the hidden player in 8 tries. Each guess fills a row of attribute cells
   (green exact, yellow close, grey no match; numeric cells add an up/down arrow). Entry point: bootGame. */

import { bootGame } from '../../ui/shell.js';
import { el, setVars } from '../../ui/dom.js';
import { createSearch } from '../../ui/search.js';
import { teamBadge, flag } from '../../ui/badge.js';
import { toast } from '../../ui/toast.js';
import { t, tx } from '../../engine/i18n.js';
import { loadSport } from '../../engine/data.js';
import { loadProgress, saveProgress } from '../../engine/storage.js';
import { sportById } from '../../registry.js';
import { paintIcons } from '../../icons.js';
import { attributesFor, lastTeamId } from './attributes.js';
import { MAX_GUESSES, HINT_AFTER, pickAnswer, evaluateGuess, isWin, hintFor, buildResult } from './logic.js';
import './strings.js';

/* ---------- DOM helpers ---------- */

function iconFor(c) {
  if (c.status === 'ok') return 'check';
  if (c.status === 'na') return null;
  if (c.numeric) return c.dir === 'up' ? 'up' : c.dir === 'down' ? 'down' : 'x';
  return c.status === 'close' ? 'minus' : 'x';
}

function statusText(c) {
  let s = t(`mystery.status.${c.status}`);
  if (c.numeric && c.dir) s += `, ${t(c.dir === 'up' ? 'mystery.higher' : 'mystery.lower')}`;
  return s;
}

/** Content of a value: monogram for a team, flag for a country, text. `compact` drops the text next to a monogram. */
function valueNodes(display, { compact }) {
  if (!display) return [el('span', { class: 'mys-dash' }, '—')];
  const nodes = [];
  if (display.team) nodes.push(teamBadge(display.team, { size: compact ? 'sm' : 'md' }));
  if (display.flags?.length) nodes.push(el('span', { class: 'mys-flag', 'aria-hidden': 'true' }, flag(display.flags[0])));
  if (!(display.team && compact)) nodes.push(el('span', { class: 'mys-value' }, display.text));
  return nodes;
}

function cellNode(c, i, attr) {
  const cls = { ok: 'cell--ok', close: 'cell--warn', bad: 'cell--bad' }[c.status] ?? 'cell--filled';
  const icon = iconFor(c);
  const node = el('div', { class: `cell mys-cell ${cls}`, role: 'cell' },
    icon ? el('span', { class: 'mys-cell__icon', 'data-icon': icon, 'aria-hidden': 'true' }) : null,
    el('span', { class: 'mys-cell__body' }, valueNodes(c.display, { compact: true })),
    el('span', { class: 'sr-only' }, `${tx(attr.label)}: ${c.display?.text ?? '—'}. ${statusText(c)}`));
  return setVars(node, { '--i': String(i) });
}

function rowNode(p, row, attrs, animate) {
  const node = el('div', { class: `mys-row${animate ? ' mys-row--new' : ''}`, role: 'row' },
    el('span', { class: 'mys-name', role: 'rowheader' },
      p.nationality?.[0] ? el('span', { class: 'mys-flag', 'aria-hidden': 'true' }, flag(p.nationality[0])) : null,
      el('span', { class: 'mys-name__text' }, p.name)),
    row.map((c, i) => cellNode(c, i, attrs[i])));
  paintIcons(node);
  return node;
}

/** The result card: name, flag, and the career teams as monograms. */
function summaryNode(answer, data) {
  const ids = [...new Set((answer.stints ?? []).map((s) => s.teamId))];
  return el('div', { class: 'mys-summary' },
    el('p', { class: 'mys-summary__name' },
      answer.nationality?.[0] ? el('span', { class: 'mys-flag', 'aria-hidden': 'true' }, flag(answer.nationality[0]), ' ') : null,
      answer.name),
    el('ul', { class: 'mys-summary__teams' }, ids.map((id) => {
      const tm = data.teamById.get(id);
      return el('li', {}, tm ? teamBadge(tm, { size: 'sm' }) : el('span', { class: 'tag' }, id), el('span', { class: 'sr-only' }, tm?.name ?? id));
    })));
}

/* ---------- game ---------- */

bootGame({
  id: 'mystery',
  async render(ctx) {
    const data = await loadSport(ctx.sport);
    const attrs = attributesFor(ctx.sport);
    if (!attrs.length) throw new Error(`no attributes for ${ctx.sport}`);
    const answer = pickAnswer(data, ctx.rng, ctx.mode);
    const sportName = tx(sportById(ctx.sport)?.name);
    const persist = ctx.mode === 'daily';

    // progress: { answer, guesses, hinted, over, won }; ignored when the data changed (other answer)
    let state = { answer: answer.id, guesses: [], hinted: false, over: false, won: false };
    if (persist) {
      const saved = loadProgress('mystery', ctx.sport, ctx.dateKey);
      if (saved && saved.answer === answer.id && Array.isArray(saved.guesses)) {
        state = {
          answer: answer.id,
          guesses: saved.guesses.filter((id) => data.playerById.has(id)).slice(0, MAX_GUESSES),
          hinted: !!saved.hinted,
          over: !!saved.over,
          won: !!saved.won,
        };
      }
    }
    const save = () => { if (persist) saveProgress('mystery', ctx.sport, ctx.dateKey, state); };

    /* -- controls -- */
    const guessed = new Set(state.guesses);
    const items = data.players.map((p) => {
      const tm = data.teamById.get(lastTeamId(p));
      return { id: p.id, names: p.names, label: p.name, sub: tm?.short, fame: p.fame };
    });
    const search = createSearch({
      items, exclude: guessed,
      onPick: (it) => submit(data.playerById.get(it.id)),
    });
    const counter = el('p', { class: 'counter', 'aria-live': 'off' });
    const hintLabel = el('span', {}, t('mystery.hint'));
    const hintBtn = el('button', { class: 'btn btn--sm', type: 'button' }, el('span', { 'data-icon': 'bulb', 'aria-hidden': 'true' }), hintLabel);
    const giveBtn = el('button', { class: 'btn btn--sm btn--ghost', type: 'button' }, t('mystery.giveUp'));
    const toolbar = el('div', { class: 'toolbar' }, counter, el('div', { class: 'mys-actions' }, hintBtn, giveBtn));
    const intro = el('p', { class: 'hint' }, t('mystery.intro'));
    const hintLine = el('p', { class: 'hint mys-hintline', hidden: true });
    const live = el('p', { class: 'sr-only', 'aria-live': 'polite' });

    /* -- board: sticky header row, guess rows (newest on top), sunken placeholders -- */
    const head = el('div', { class: 'mys-row mys-row--head', role: 'row' },
      el('span', { class: 'mys-head mys-head--name', role: 'columnheader' }, t('mystery.player')),
      attrs.map((a) => el('span', { class: 'mys-head', role: 'columnheader', title: tx(a.label) }, tx(a.label))));
    const table = el('div', { class: 'mys-table', role: 'table', 'aria-label': t('mystery.board') }, head);
    setVars(table, { '--mys-n': String(attrs.length) });
    const board = el('div', { class: 'mys-board', tabindex: '0', role: 'group', 'aria-label': t('mystery.board') }, table);
    ctx.root.append(el('section', { class: 'card panel mys-panel' }, search.node, toolbar, intro, hintLine, board, live));

    function addRow(id, animate) {
      const p = data.playerById.get(id);
      const row = evaluateGuess(p, answer, data, attrs);
      head.after(rowNode(p, row, attrs, animate));
      return row;
    }

    function renderPlaceholders() {
      table.querySelectorAll('.mys-row--empty').forEach((n) => n.remove());
      for (let i = state.guesses.length; i < MAX_GUESSES; i++) {
        table.append(el('div', { class: 'mys-row mys-row--empty', 'aria-hidden': 'true' },
          el('span', { class: 'mys-name mys-name--empty' }),
          attrs.map(() => el('span', { class: 'cell' }))));
      }
    }

    function renderHint() {
      hintLine.replaceChildren();
      hintLine.hidden = !state.hinted;
      if (!state.hinted) return;
      const attr = hintFor(answer, data, attrs);
      const display = attr ? attr.value(answer, data) : null;
      hintLine.append(
        el('span', { class: 'mys-hintline__icon', 'data-icon': 'bulb', 'aria-hidden': 'true' }),
        el('span', { class: 'mys-hintline__label' }, `${t('mystery.hintLead')} · ${attr ? tx(attr.label) : ''}:`),
        el('span', { class: 'mys-hintline__value' }, valueNodes(display, { compact: false })));
      paintIcons(hintLine);
    }

    function refresh() {
      const n = state.guesses.length;
      counter.textContent = state.over ? '' : t('mystery.left', { n: MAX_GUESSES - n });
      hintBtn.disabled = state.over || state.hinted || n < HINT_AFTER;
      hintBtn.title = n < HINT_AFTER ? t('mystery.hintLocked', { n: HINT_AFTER }) : '';
      giveBtn.disabled = state.over;
      search.setDisabled(state.over);
      intro.hidden = n > 0;
      renderPlaceholders();
      renderHint();
    }

    function makeResult() {
      const rows = state.guesses.map((id) => evaluateGuess(data.playerById.get(id), answer, data, attrs));
      return {
        ...buildResult({ answer, guessRows: rows, won: state.won, hinted: state.hinted, puzzleNo: ctx.puzzleNo, sportName }),
        summary: summaryNode(answer, data),
      };
    }

    function finish(won) {
      state.over = true;
      state.won = won;
      save();
      refresh();
      ctx.finish(makeResult());
    }

    function submit(p) {
      if (!p || state.over) return;
      if (state.guesses.includes(p.id)) { toast(t('mystery.alreadyGuessed')); return; }
      state.guesses.push(p.id);
      guessed.add(p.id);
      const row = addRow(p.id, true);
      const ok = row.filter((c) => c.status === 'ok').length;
      live.textContent = `${p.name}: ${t('mystery.summary', { ok, total: attrs.length })}`;
      if (isWin(p, answer) || state.guesses.length >= MAX_GUESSES) finish(isWin(p, answer));
      else { save(); refresh(); }
    }

    hintBtn.addEventListener('click', () => {
      if (state.over || state.hinted || state.guesses.length < HINT_AFTER) return;
      state.hinted = true;
      save();
      refresh();
    });
    giveBtn.addEventListener('click', () => { if (!state.over) finish(false); });

    /* -- restore and draw -- */
    for (const id of state.guesses) addRow(id, false);
    renderPlaceholders();
    refresh();
    if (state.over) ctx.showFinished(makeResult());
  },
});
