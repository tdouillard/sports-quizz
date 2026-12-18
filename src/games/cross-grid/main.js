/* Cross grid page: a 3×3 grid of row × column criteria. Daily = solo with 9 guesses (saved after each move).
   Practice also offers two players on one device (tic-tac-toe rules, see logic.js). */

import { bootGame } from '../../ui/shell.js';
import { el } from '../../ui/dom.js';
import { paintIcons } from '../../icons.js';
import { t } from '../../engine/i18n.js';
import { loadSport } from '../../engine/data.js';
import { loadProgress, saveProgress } from '../../engine/storage.js';
import { sportById } from '../../registry.js';
import {
  makePuzzle, newState, guess, giveUp, score, shareText, winningLine, MAX_GUESSES,
} from './logic.js';
import { renderBoard, summaryNode, openGuessDialog, buildItems } from './view.js';

const GAME = 'cross-grid';
const ERRORS = {
  finished: 'cross-grid.errFinished', filled: 'cross-grid.errFilled', unknown: 'cross-grid.errUnknown',
  used: 'cross-grid.errUsed', tried: 'cross-grid.errTried',
};

/** Saved progress is reused only when it belongs to this exact grid and is well formed. */
function restore(saved, puzzle, data) {
  if (!saved || saved.sig !== puzzle.sig || saved.mode !== 'solo' || !Array.isArray(saved.cells) || saved.cells.length !== 9) return null;
  if (saved.cells.some((c) => c.pid && !data.playerById.has(c.pid))) return null;
  return saved;
}

bootGame({
  id: GAME,
  async render(ctx) {
    const data = await loadSport(ctx.sport);
    const puzzle = makePuzzle(data, ctx.rng, { year: new Date().getUTCFullYear() });
    if (!puzzle) throw new Error('cross-grid: no grid could be built for this sport');
    const daily = ctx.mode === 'daily';
    const sportName = sportById(ctx.sport)?.name.en ?? ctx.sport;
    const items = buildItems(data);

    let state = (daily && restore(loadProgress(GAME, ctx.sport, ctx.dateKey), puzzle, data)) || newState(puzzle);
    let dialog = null;

    const counter = el('span', { class: 'counter', 'aria-live': 'polite' });
    const giveUpBtn = el('button', { class: 'btn btn--ghost btn--sm', type: 'button' }, t('giveUp'));
    const boardBox = el('div', { class: 'cg-boardbox' });
    const statusNode = el('p', { class: 'cg-status', 'aria-live': 'polite' });
    const hintNode = el('p', { class: 'hint' });
    const soloBtn = el('button', { class: 'chip', type: 'button' }, t('cross-grid.modeSolo'));
    const duoBtn = el('button', { class: 'chip', type: 'button' }, t('cross-grid.modeDuo'));
    const modeBox = daily ? null : el('div', { class: 'chips', role: 'group', 'aria-label': t('mode') }, soloBtn, duoBtn);
    const panel = el('div', { class: 'panel cg-panel' },
      el('div', { class: 'toolbar' }, counter, giveUpBtn),
      modeBox,
      boardBox,
      statusNode,
      hintNode);
    ctx.root.append(panel);

    const isDuo = () => state.mode === 'duo';
    const playerLabel = (p) => t(p === 'O' ? 'cross-grid.playerO' : 'cross-grid.playerX');

    function setStatus(key, vars, ok) {
      const icon = ok === true ? 'check' : ok === false ? 'x' : 'bulb';
      statusNode.replaceChildren(el('span', { 'data-icon': icon, 'aria-hidden': 'true' }), el('span', {}, key ? t(key, vars) : ''));
      paintIcons(statusNode);
    }

    function persist() {
      if (daily) saveProgress(GAME, ctx.sport, ctx.dateKey, state);
    }

    function resultOf() {
      if (isDuo()) {
        const w = state.winner;
        return {
          won: w !== 'draw',
          title: w === 'draw' ? t('cross-grid.draw') : t('cross-grid.winner', { player: playerLabel(w) }),
        };
      }
      const s = score(state, data);
      return {
        won: s.won,
        title: s.won ? t('cross-grid.perfect') : undefined,
        score: s.filled,
        numeric: s.rarity,
        higherIsBetter: true,
        summary: summaryNode(s),
        shareText: shareText({ sportName, puzzleNo: ctx.puzzleNo, state, data }),
      };
    }

    function finish() {
      ctx.finish(resultOf());
    }

    function paint() {
      const s = score(state, data);
      if (isDuo()) {
        counter.textContent = state.finished ? '' : t('cross-grid.turn', { player: playerLabel(state.turn) });
      } else {
        counter.textContent = t('cross-grid.status', { left: Math.max(0, MAX_GUESSES - state.guesses), filled: s.filled });
      }
      giveUpBtn.hidden = isDuo() || state.finished;
      hintNode.textContent = t(isDuo() ? 'cross-grid.duoHint' : 'cross-grid.hint');
      soloBtn.setAttribute('aria-pressed', String(!isDuo()));
      duoBtn.setAttribute('aria-pressed', String(isDuo()));
      boardBox.replaceChildren(renderBoard({
        puzzle, data, state, reveal: state.finished, winLine: isDuo() ? winningLine(state) : null, onCell: openCell,
      }));
    }

    function onGuess(cell, pid) {
      const r = guess(state, puzzle, data, cell, pid);
      if (r.error) {
        setStatus(ERRORS[r.error], {}, false);
        return;
      }
      state = r.state;
      const name = data.playerById.get(pid)?.name ?? pid;
      if (isDuo()) setStatus(r.ok ? 'cross-grid.duoOk' : 'cross-grid.duoMiss', { name, player: playerLabel(state.cells[cell].owner) }, r.ok);
      else setStatus(r.ok ? 'cross-grid.okCell' : 'cross-grid.miss', { name }, r.ok);
      persist();
      paint();
      if (state.finished) finish();
    }

    function openCell(cell) {
      if (state.finished || state.cells[cell].pid) return;
      const exclude = new Set(state.used);
      if (!isDuo()) for (const id of state.cells[cell].miss) exclude.add(id);
      const r = Math.floor(cell / 3);
      const c = cell % 3;
      dialog = openGuessDialog({
        rowCrit: puzzle.rows[r], colCrit: puzzle.cols[c], items, exclude,
        onSubmit: (pid) => onGuess(cell, pid),
      });
    }

    function setMode(mode) {
      if ((mode === 'duo') === isDuo()) return;
      dialog?.remove();
      state = newState(puzzle, mode);
      setStatus('', {}, null);
      paint();
    }

    giveUpBtn.addEventListener('click', () => {
      if (state.finished) return;
      state = giveUp(state);
      persist();
      paint();
      finish();
    });
    soloBtn.addEventListener('click', () => setMode('solo'));
    duoBtn.addEventListener('click', () => setMode('duo'));

    paint();
    paintIcons(panel);
    if (daily && state.finished) ctx.showFinished(resultOf());

    return () => { dialog?.remove(); };
  },
});
