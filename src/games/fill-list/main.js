/* Fill the list (Sporcle-style): name every row of a sports list before the clock runs out.
   Contract: docs/GAME-API.md. Pure rules live in logic.js. */

import { bootGame } from '../../ui/shell.js';
import { el, setVars } from '../../ui/dom.js';
import { paintIcons } from '../../icons.js';
import { t, tx, addStrings, getLang } from '../../engine/i18n.js';
import { loadLists, loadSport } from '../../engine/data.js';
import { loadProgress, saveProgress } from '../../engine/storage.js';
import { norm } from '../../engine/text.js';
import { createSearch } from '../../ui/search.js';
import { countryName } from '../../ui/badge.js';
import { SPORTS } from '../../registry.js';
import { pickList, newGame, tryAnswer, isWon, shareText, formatTime, formatClock, suggestionPool, doneSuggestionIds } from './logic.js';
import { pauseWithPanel } from '../../ui/panel-pause.js';

const ID = 'fill-list';
const TICK_MS = 250;
const WARN_SEC = 30;
const BOARD_PARTS = 3; // rows are split into up to three tables, side by side on wide screens
const SUGGESTIONS = 8;

/** Display name and English name of a country code: the suggestion pool's country names. */
const countryNames = (code) => [countryName(code, getLang()), countryName(code, 'en')];

addStrings({
  en: {
    'fill-list.answer': 'Type an answer',
    'fill-list.placeholder': 'Type an answer…',
    'fill-list.startHint': 'The clock starts with your first letter. Right answers fill in as you type.',
    'fill-list.score': '{found} / {total} found',
    'fill-list.list': 'List',
    'fill-list.random': 'Random list',
    'fill-list.announce': '{name}: {n} rows',
    'fill-list.announce1': '{name}: 1 row',
    'fill-list.summary': '{found}/{total} in {time}',
    'fill-list.progress': 'Rows found',
    'fill-list.timeLeft': 'Time left',
    'fill-list.found': 'Found',
    'fill-list.missed': 'Missed',
  },
  fr: {
    'fill-list.answer': 'Saisissez une réponse',
    'fill-list.placeholder': 'Saisissez une réponse…',
    'fill-list.startHint': 'Le chrono démarre à votre première lettre. Les bonnes réponses apparaissent en tapant.',
    'fill-list.score': '{found} / {total} trouvés',
    'fill-list.list': 'Liste',
    'fill-list.random': 'Liste au hasard',
    'fill-list.announce': '{name} : {n} lignes',
    'fill-list.announce1': '{name} : 1 ligne',
    'fill-list.summary': '{found}/{total} en {time}',
    'fill-list.progress': 'Lignes trouvées',
    'fill-list.timeLeft': 'Temps restant',
    'fill-list.found': 'Trouvé',
    'fill-list.missed': 'Manqué',
  },
  de: {
    'fill-list.answer': 'Antwort eingeben',
    'fill-list.placeholder': 'Antwort eingeben…',
    'fill-list.startHint': 'Die Zeit läuft mit dem ersten Buchstaben. Richtige Antworten erscheinen beim Tippen.',
    'fill-list.score': '{found} / {total} gefunden',
    'fill-list.list': 'Liste',
    'fill-list.random': 'Zufällige Liste',
    'fill-list.announce': '{name}: {n} Zeilen',
    'fill-list.announce1': '{name}: 1 Zeile',
    'fill-list.summary': '{found}/{total} in {time}',
    'fill-list.progress': 'Gefundene Zeilen',
    'fill-list.timeLeft': 'Verbleibende Zeit',
    'fill-list.found': 'Gefunden',
    'fill-list.missed': 'Verpasst',
  },
});

bootGame({
  id: ID,
  async render(ctx) {
    const lists = (await loadLists(ctx.sport)).filter((l) => Array.isArray(l.rows) && l.rows.length > 0);
    if (lists.length === 0) throw new Error(`fill-list: no list for ${ctx.sport}`);
    const data = await loadSport(ctx.sport); // distractors for the suggestions (cached)
    const daily = ctx.mode === 'daily';
    const raw = daily ? loadProgress(ID, ctx.sport, ctx.dateKey) : null;
    const savedList = raw ? lists.find((l) => l.id === raw.listId) : null;
    const list = savedList ?? pickList(lists, ctx.rng);
    const sportLabel = tx(SPORTS.find((s) => s.id === ctx.sport)?.name) || ctx.sport;

    const slot = el('div', { class: 'fl-slot' });
    let stop = null;
    const mount = (l, s = null) => {
      stop?.();
      stop = null;
      slot.replaceChildren();
      stop = play({ list: l, saved: s, ctx, slot, sportLabel, data });
    };

    const head = [];
    if (daily) {
      mount(list, savedList ? raw : null);
    } else {
      // Practice: any list of the sport, or a random one (drawn from the practice seed).
      const select = el('select', { class: 'pb-select' },
        el('option', { value: 'random' }, t('fill-list.random')),
        lists.map((l, i) => el('option', { value: String(i), selected: l.id === list.id || undefined }, tx(l.title))));
      select.addEventListener('change', () => {
        const next = select.value === 'random' ? pickList(lists, ctx.rng) : lists[Number(select.value)];
        select.value = String(lists.indexOf(next));
        mount(next);
      });
      head.push(el('div', { class: 'panel fl-pick' },
        el('label', { class: 'fl-pick__label' }, el('span', { class: 'counter' }, t('fill-list.list')), select)));
      mount(list);
    }
    ctx.root.append(...head, slot);
    return () => { stop?.(); stop = null; };
  },
});

/** Builds one playable board into `slot` and returns its cleanup (clears the clock). */
function play({ list, saved, ctx, slot, sportLabel, data }) {
  const daily = ctx.mode === 'daily';
  const total = list.rows.length;
  const limit = list.minutes * 60;
  const ans = list.answerCol ?? 1;
  const game = newGame(list, saved?.found ?? []);
  const pool = suggestionPool(list, data, { countryNames });
  const exclude = new Set(); // suggestion ids to hide (answers already found)
  const syncExclude = () => {
    exclude.clear();
    for (const id of doneSuggestionIds(pool.items, game.found)) exclude.add(id);
  };
  syncExclude();

  // Clock: wall-clock based, paused only while the "What's new" panel is open. A saved clock keeps running while the page was closed.
  let started = !!saved?.started;
  let over = !!saved?.done;
  let left = limit; // seconds left; frozen once the game is over
  let deadline = 0;
  if (over) {
    left = saved.remaining ?? 0;
  } else if (started) {
    const away = saved.savedAt ? (Date.now() - saved.savedAt) / 1000 : 0;
    left = Math.max(0, (saved.remaining ?? limit) - away);
    deadline = Date.now() + left * 1000;
  }
  let timer = null;
  let heldAt = null; // when the panel stopped the clock
  const remainingNow = () => {
    if (over) return left;
    if (!started) return limit;
    return Math.max(0, (deadline - (heldAt ?? Date.now())) / 1000);
  };

  // ----- DOM -----
  const answerNodes = [];
  const board = buildBoard(list, answerNodes);
  const clockTime = el('span', { class: 'fl-clock__time' });
  const clock = el('div', { class: 'fl-clock' }, el('span', { class: 'fl-clock__icon', 'data-icon': 'clock' }),
    el('span', { class: 'sr-only' }, t('fill-list.timeLeft')), clockTime);
  const score = el('span', { class: 'counter' });
  const bar = el('div', { class: 'fl-progress__bar' });
  const track = el('div', { class: 'fl-progress', role: 'progressbar', 'aria-label': t('fill-list.progress'),
    'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': '0' }, bar);
  // Answer box with suggestions (shared .search combobox: arrows, Enter, tap). Picking goes through attempt().
  const search = createSearch({
    items: pool.items, exclude, limit: SUGGESTIONS, placeholder: t('fill-list.placeholder'),
    onPick: (it) => { input.value = it.label; attempt(it.label); },
  });
  search.node.classList.add('fl-search');
  const input = search.input;
  input.classList.add('fl-input');
  input.setAttribute('aria-label', t('fill-list.answer'));
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('autocorrect', 'off');
  input.setAttribute('enterkeyhint', 'done');
  const giveUp = el('button', { class: 'btn btn--ghost fl-giveup', type: 'button' },
    el('span', { 'data-icon': 'eye' }), t('giveUp'));
  const hint = el('p', { class: 'hint fl-hint' }, t('fill-list.startHint'));
  hint.hidden = started;
  const live = el('p', { class: 'sr-only', role: 'status' });
  const panel = el('div', { class: 'panel fl-panel' },
    el('div', { class: 'fl-bar-row' }, el('h2', { class: 'fl-title' }, tx(list.title)), clock),
    track,
    el('div', { class: 'fl-bar-row' }, score),
    el('div', { class: 'fl-input-row' }, search.node, giveUp),
    hint, live);
  paintIcons(clock);
  slot.append(panel, board);

  const paintScore = () => {
    const n = game.found.size;
    score.textContent = t('fill-list.score', { found: n, total });
    setVars(bar, { '--fl-p': `${((100 * n) / total).toFixed(2)}%` });
    track.setAttribute('aria-valuenow', String(n));
  };
  const paintClock = () => {
    const sec = remainingNow();
    clockTime.textContent = formatClock(Math.ceil(sec));
    clock.classList.toggle('fl-low', started && !over && sec <= WARN_SEC);
  };
  const markFound = (i) => {
    const node = answerNodes[i];
    node.className = 'cell cell--filled cell--ok fl-ans';
    node.dataset.state = 'ok';
    node.replaceChildren(el('span', { class: 'fl-ans__text' }, String(list.rows[i].cells[ans] ?? '')),
      el('span', { 'data-icon': 'check', class: 'fl-ans__icon' }), el('span', { class: 'sr-only' }, t('fill-list.found')));
    paintIcons(node);
  };
  const markMissed = (i) => {
    const node = answerNodes[i];
    node.className = 'cell cell--filled cell--bad fl-ans';
    node.dataset.state = 'bad';
    node.replaceChildren(el('span', { class: 'fl-ans__text' }, String(list.rows[i].cells[ans] ?? '')),
      el('span', { 'data-icon': 'x', class: 'fl-ans__icon' }), el('span', { class: 'sr-only' }, t('fill-list.missed')));
    paintIcons(node);
  };
  const lockBoard = () => {
    search.clear();
    search.setDisabled(true);
    giveUp.disabled = true;
    hint.hidden = true;
    for (let i = 0; i < total; i++) if (!game.found.has(i)) markMissed(i);
  };

  // ----- saving and ending -----
  const persist = () => {
    if (!daily) return;
    saveProgress(ID, ctx.sport, ctx.dateKey, {
      listId: list.id, found: [...game.found].sort((a, b) => a - b),
      started, done: over, remaining: remainingNow(), savedAt: Date.now(),
    });
  };
  const makeResult = () => {
    const found = game.found.size;
    const elapsedSec = Math.round(limit - left);
    return {
      won: isWon(game), score: found, numeric: found, higherIsBetter: true,
      summary: el('p', { class: 'sheet__body' }, t('fill-list.summary', { found, total, time: formatTime(elapsedSec) })),
      shareText: shareText({ sportLabel, puzzleNo: ctx.puzzleNo, title: tx(list.title), found, total, elapsedSec }),
    };
  };
  const end = () => {
    if (over) return;
    left = remainingNow();
    over = true;
    clearInterval(timer);
    timer = null;
    lockBoard();
    paintScore();
    paintClock();
    persist();
    ctx.finish(makeResult());
  };

  // ----- clock -----
  const tick = () => {
    if (over) return;
    if (remainingNow() <= 0) { end(); return; }
    paintClock();
  };
  const onPause = () => {
    if (!started || over) return;
    clearInterval(timer);
    timer = null;
    heldAt = Date.now();
  };
  const onResume = () => {
    if (heldAt === null) return;
    deadline += Date.now() - heldAt;
    heldAt = null;
    timer = setInterval(tick, TICK_MS);
    persist(); // the saved clock runs from its last save: without this, a reload would count the pause
    tick();
  };
  const pause = pauseWithPanel({ root: ctx.root, onPause, onResume });
  const startClock = () => {
    started = true;
    deadline = Date.now() + limit * 1000;
    hint.hidden = true;
    timer = setInterval(tick, TICK_MS);
    paintClock();
    persist();
  };

  // ----- answers: every keystroke (typed or picked from a suggestion) checks the text against all unfilled rows -----
  // A wrong answer just stays in the box, as it always did.
  const attempt = (text) => {
    if (over || !norm(text)) return;
    if (!started) startClock();
    const typed = text.trim();
    const filled = tryAnswer(game, text);
    if (filled.length === 0) return;
    filled.forEach(markFound);
    input.value = '';
    search.clear();
    syncExclude();
    paintScore();
    live.textContent = filled.length === 1
      ? t('fill-list.announce1', { name: typed })
      : t('fill-list.announce', { name: typed, n: filled.length });
    persist();
    if (isWon(game)) end();
  };
  input.addEventListener('input', () => attempt(input.value));
  giveUp.addEventListener('click', () => end());

  // ----- first paint (restores saved progress) -----
  for (const i of game.found) markFound(i);
  paintScore();
  paintClock();
  if (over) {
    lockBoard();
    ctx.showFinished(makeResult());
  } else if (started) {
    timer = setInterval(tick, TICK_MS);
    if (pause.active()) onPause();
    else if (remainingNow() <= 0) end();
  }

  return () => { pause.stop(); clearInterval(timer); timer = null; };
}

/** Rows split over BOARD_PARTS tables (each with its own header row). Fills `answerNodes[rowIndex]`. */
function buildBoard(list, answerNodes) {
  const ans = list.answerCol ?? 1;
  const headers = tx(list.headers);
  const hs = Array.isArray(headers) ? headers : [];
  const cols = Math.max(list.rows[0].cells.length, hs.length, ans + 1);
  const narrow = Array.from({ length: cols }, (_, c) => list.rows.every((r) => String(r.cells[c] ?? '').length <= 6));
  const size = Math.ceil(list.rows.length / BOARD_PARTS);
  const parts = [];
  for (let from = 0; from < list.rows.length; from += size) {
    const trs = [];
    for (let i = from; i < Math.min(list.rows.length, from + size); i++) {
      const row = list.rows[i];
      const tds = [];
      for (let c = 0; c < cols; c++) {
        const cls = `fl-td${narrow[c] ? ' fl-td--narrow' : ''}${c === ans ? ' fl-td--ans' : ''}`;
        if (c === ans) {
          const node = el('div', { class: 'cell fl-ans', 'data-state': 'open' });
          answerNodes[i] = node;
          tds.push(el('td', { class: cls }, node));
        } else {
          tds.push(el('td', { class: cls }, String(row.cells[c] ?? '')));
        }
      }
      trs.push(el('tr', {}, tds));
    }
    const headRow = el('tr', {}, Array.from({ length: cols }, (_, c) =>
      el('th', { scope: 'col', class: `${narrow[c] ? 'fl-td--narrow' : ''}${c === ans ? ' fl-td--ans' : ''}` }, hs[c] ?? '')));
    parts.push(el('div', { class: 'card fl-part' },
      el('table', { class: 'fl-table' }, el('thead', {}, headRow), el('tbody', {}, trs))));
  }
  return el('div', { class: 'fl-board' }, parts);
}
