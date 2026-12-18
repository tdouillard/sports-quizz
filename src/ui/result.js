/* Result dialog (Pebble sheet): title, answer, the game's summary node, stats (daily), share, countdown or "new puzzle". */

import { el } from './dom.js';
import { t } from '../engine/i18n.js';
import { msToNextDay } from '../engine/seed.js';
import { paintIcons } from '../icons.js';
import { toast } from './toast.js';

function fmt(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast(t('copied')); return true; }
  catch { toast(text); return false; }
}

function statsBlock(stats) {
  const rate = stats.played ? Math.round((100 * stats.won) / stats.played) : 0;
  const cell = (n, label) => el('div', { class: 'stat' }, el('strong', { class: 'stat__n' }, n), el('span', { class: 'stat__label' }, label));
  return el('div', { class: 'stats' },
    cell(stats.played, t('played')), cell(rate, t('winRate')),
    cell(stats.streak, t('currentStreak')), cell(stats.maxStreak, t('maxStreak')));
}

export function showResult({ mode, result, stats, weekly, onNew }) {
  document.querySelector('dialog.result')?.remove();
  const dlg = el('dialog', { class: 'sheet result', 'aria-labelledby': 'result-title' });
  let timer = null;
  const countdown = el('p', { class: 'result__next' });
  const tick = () => { countdown.textContent = t('nextIn', { time: fmt(msToNextDay()) }); };

  const actions = el('div', { class: 'sheet__actions' });
  if (result.shareText) {
    const shareBtn = el('button', { class: 'btn', type: 'button' }, el('span', { 'data-icon': 'share' }), t('share'));
    shareBtn.addEventListener('click', () => copyText(result.shareText));
    actions.append(shareBtn);
  }
  const newBtn = el('button', { class: 'btn btn--primary', type: 'button' }, el('span', { 'data-icon': 'shuffle' }), t('newPuzzle'));
  newBtn.addEventListener('click', () => { dlg.close(); onNew?.(); });
  const closeBtn = el('button', { class: 'btn btn--ghost', type: 'button' }, t('close'));
  closeBtn.addEventListener('click', () => dlg.close());
  actions.append(closeBtn, newBtn);

  dlg.append(...[
    el('h2', { class: `sheet__title ${result.won ? 'result__title--ok' : 'result__title--bad'}`, id: 'result-title' },
      el('span', { 'data-icon': result.won ? 'check' : 'x' }), result.title ?? t(result.won ? 'won' : 'lost')),
    result.answer ? el('p', { class: 'sheet__body' }, t('answerWas', { answer: result.answer })) : null,
    result.summary ?? null,
    mode === 'daily' && stats ? statsBlock(stats) : null,
    mode === 'daily' && !weekly ? countdown : null,
    actions,
  ].filter(Boolean));
  dlg.addEventListener('close', () => { clearInterval(timer); dlg.remove(); });
  document.body.append(dlg);
  paintIcons(dlg);
  if (mode === 'daily' && !weekly) { tick(); timer = setInterval(tick, 1000); }
  dlg.showModal();
  return dlg;
}
