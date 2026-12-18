/* Name search with suggestions (combobox). Accents, case and punctuation are ignored; famous names first.
   createSearch({ items: [{ id, names: string[], label, sub?, fame? }], onPick(item), exclude?: Set, placeholder? })
   → { node, focus(), clear(), setDisabled(bool) } */

import { el } from './dom.js';
import { searchItems, norm } from '../engine/text.js';
import { t } from '../engine/i18n.js';

let uid = 0;

export function createSearch({ items, onPick, exclude, placeholder, limit = 8 }) {
  for (const it of items) it._n ??= new Map(it.names.map((n) => [n, norm(n)]));
  const id = `search-${++uid}`;
  const input = el('input', {
    class: 'input', type: 'text', role: 'combobox', autocomplete: 'off', spellcheck: 'false',
    'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': `${id}-list`, placeholder: placeholder ?? t('search'),
  });
  const list = el('ul', { class: 'search__list', role: 'listbox', id: `${id}-list`, hidden: true });
  const node = el('div', { class: 'search' }, input, list);
  let results = [];
  let active = -1;

  function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; }
  function render() {
    list.replaceChildren();
    if (!input.value.trim()) return close();
    results = searchItems(input.value, items, { limit, exclude });
    if (!results.length) {
      list.append(el('li', { class: 'search__empty' }, t('noResults')));
    } else {
      results.forEach((it, i) => {
        const li = el('li', { class: 'search__item', role: 'option', id: `${id}-opt-${i}`, 'aria-selected': String(i === active) },
          el('span', { class: 'search__label' }, it.label ?? it.names[0]),
          it.sub ? el('span', { class: 'search__sub' }, it.sub) : null);
        li.addEventListener('mousedown', (e) => { e.preventDefault(); choose(i); });
        list.append(li);
      });
    }
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-activedescendant', active >= 0 ? `${id}-opt-${active}` : '');
  }
  function choose(i) {
    const it = results[i];
    if (!it) return;
    input.value = '';
    close();
    onPick(it);
  }

  input.addEventListener('input', () => { active = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(results.length - 1, active + 1); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); render(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(active < 0 ? 0 : active); }
    else if (e.key === 'Escape') { close(); }
  });
  input.addEventListener('blur', () => setTimeout(close, 100));

  return {
    node,
    focus: () => input.focus(),
    clear: () => { input.value = ''; close(); },
    setDisabled: (v) => { input.disabled = !!v; },
    input,
  };
}
