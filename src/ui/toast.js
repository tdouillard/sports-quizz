import { el } from './dom.js';

let current = null;
export function toast(message, ms = 2200) {
  current?.remove();
  current = el('div', { class: 'toast', role: 'status' }, message);
  document.body.append(current);
  const mine = current;
  setTimeout(() => { mine.remove(); if (current === mine) current = null; }, ms);
}
