/* A bar at the bottom of the page that stays until the player acts: "A new version is available [Reload]".
   One bar per `id`; showing the same id again replaces it. Home keeps these bars when it renders again. */
import { el } from './dom.js';
import { t } from '../engine/i18n.js';
import { iconSvg } from '../icons.js';

export function showNotice({ id, text, action, onAction }) {
  hideNotice(id);
  const act = el('button', { class: 'btn btn--sm btn--primary', type: 'button' }, action);
  const close = el('button', { class: 'btn btn--sm btn--ghost', type: 'button', 'aria-label': t('close') });
  close.innerHTML = iconSvg('x');
  const bar = el('div', { class: 'app-notice', role: 'status', 'data-notice': id }, el('span', { class: 'app-notice__text' }, text), act, close);
  act.addEventListener('click', () => { bar.remove(); onAction(); });
  close.addEventListener('click', () => bar.remove());
  document.body.append(bar);
}

export function hideNotice(id) {
  document.querySelector(`[data-notice="${id}"]`)?.remove();
}
