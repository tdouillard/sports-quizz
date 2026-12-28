/* "Photo memory": 20 rounds. Memorise the order of N pictures (60 s), then put the shuffled pictures back in order (90 s).
   One round that is not perfect ends the run; the score is the number of rounds cleared. Daily: the same run for everyone,
   saved at each step (a reload resumes the same round and the same deadline). Practice: pick the starting round, nothing
   is saved. All pictures are public domain or CC0 (Wikimedia Commons). */

import { bootGame } from '../../ui/shell.js';
import { el } from '../../ui/dom.js';
import { t, tx, addStrings } from '../../engine/i18n.js';
import { loadJSON } from '../../engine/data.js';
import { loadProgress, saveProgress, getPref, setPref } from '../../engine/storage.js';
import { paintIcons } from '../../icons.js';
import {
  MAX_ROUND, MEMORISE_MS, RECALL_MS, makeRun, checkOrder, isWon, isPerfect, resumePhase, sanitizeSaved, shareText,
} from './logic.js';
import { pauseWithPanel } from '../../ui/panel-pause.js';

const GAME = 'photo-memory';
const TICK_MS = 200;
const REACHED_PREF = `${GAME}.maxRound`;

addStrings({
  en: {
    'photo-memory.round': 'Round {n} / {total}', 'photo-memory.images': '{n} images',
    'photo-memory.times': '{m} s to memorise, {r} s to put in order', 'photo-memory.rule': 'One mistake ends the run.',
    'photo-memory.start': 'Start', 'photo-memory.loading': 'Loading images {n}/{total}',
    'photo-memory.loadError': 'Some images could not be loaded.', 'photo-memory.retry': 'Retry',
    'photo-memory.credits': 'Photo credits',
    'photo-memory.credits.intro': 'Every picture is public domain or CC0, from Wikimedia Commons.',
    'photo-memory.credits.author': 'Author', 'photo-memory.credits.unknown': 'Unknown', 'photo-memory.credits.licence': 'Licence',
    'photo-memory.credits.pd': 'Public domain', 'photo-memory.credits.source': 'Source',
    'photo-memory.from': 'Start from round', 'photo-memory.memorise': 'Memorise the order',
    'photo-memory.recall': 'Put them back in order',
    'photo-memory.memoriseHint': 'Swipe, use the arrow keys, or tap a thumbnail to jump to a picture.',
    'photo-memory.recallHint': 'Tap a picture to fill the first empty position, or the one you selected. Tap a filled position to take its picture back.',
    'photo-memory.position': '{i} / {n}', 'photo-memory.prev': 'Previous', 'photo-memory.next': 'Next',
    'photo-memory.ready': 'I’m ready', 'photo-memory.goto': 'Image {i}: {name}',
    'photo-memory.slotsLabel': 'Positions', 'photo-memory.trayLabel': 'Pictures',
    'photo-memory.slotEmpty': 'Position {i}, empty', 'photo-memory.slotFull': 'Position {i}: {name}',
    'photo-memory.undo': 'Undo', 'photo-memory.check': 'Check', 'photo-memory.left': 'Time left', 'photo-memory.hurry': 'Hurry!',
    'photo-memory.say30': '30 seconds left.', 'photo-memory.say10': '10 seconds left.', 'photo-memory.say5': '5 seconds left.',
    'photo-memory.roundCleared': 'Round {n} cleared!', 'photo-memory.nextHint': 'No clock runs here: start when you are ready.',
    'photo-memory.failed': 'Not quite: the right order is below.', 'photo-memory.timeout': 'Time is up. The right order is below.',
    'photo-memory.right': 'Right', 'photo-memory.wrong': 'Wrong', 'photo-memory.empty': 'No picture', 'photo-memory.yourPick': 'Your pick',
    'photo-memory.over': 'Run over: {n} of {total} rounds', 'photo-memory.overLine': '{n} of {total} rounds cleared.',
    'photo-memory.perfect': 'Perfect ascent', 'photo-memory.perfectLine': 'All {n} rounds cleared!',
  },
  fr: {
    'photo-memory.round': 'Manche {n} / {total}', 'photo-memory.images': '{n} images',
    'photo-memory.times': '{m} s pour mémoriser, {r} s pour les remettre en ordre', 'photo-memory.rule': 'Une seule erreur met fin à la partie.',
    'photo-memory.start': 'Commencer', 'photo-memory.loading': 'Chargement des images {n}/{total}',
    'photo-memory.loadError': 'Certaines images n’ont pas pu être chargées.', 'photo-memory.retry': 'Réessayer',
    'photo-memory.credits': 'Crédits photo',
    'photo-memory.credits.intro': 'Toutes les images sont dans le domaine public ou sous CC0, issues de Wikimedia Commons.',
    'photo-memory.credits.author': 'Auteur', 'photo-memory.credits.unknown': 'Inconnu', 'photo-memory.credits.licence': 'Licence',
    'photo-memory.credits.pd': 'Domaine public', 'photo-memory.credits.source': 'Source',
    'photo-memory.from': 'Commencer à la manche', 'photo-memory.memorise': 'Mémorisez l’ordre',
    'photo-memory.recall': 'Remettez-les dans l’ordre',
    'photo-memory.memoriseHint': 'Faites défiler, utilisez les flèches ou touchez une vignette pour aller à une image.',
    'photo-memory.recallHint': 'Touchez une image pour la placer dans la première case vide, ou dans la case choisie. Touchez une case remplie pour reprendre son image.',
    'photo-memory.position': '{i} / {n}', 'photo-memory.prev': 'Précédente', 'photo-memory.next': 'Suivante',
    'photo-memory.ready': 'C’est mémorisé', 'photo-memory.goto': 'Image {i} : {name}',
    'photo-memory.slotsLabel': 'Positions', 'photo-memory.trayLabel': 'Images',
    'photo-memory.slotEmpty': 'Position {i}, vide', 'photo-memory.slotFull': 'Position {i} : {name}',
    'photo-memory.undo': 'Annuler', 'photo-memory.check': 'Vérifier', 'photo-memory.left': 'Temps restant', 'photo-memory.hurry': 'Vite !',
    'photo-memory.say30': '30 secondes restantes.', 'photo-memory.say10': '10 secondes restantes.', 'photo-memory.say5': '5 secondes restantes.',
    'photo-memory.roundCleared': 'Manche {n} réussie !', 'photo-memory.nextHint': 'Aucun chrono ne tourne : commencez quand vous voulez.',
    'photo-memory.failed': 'Raté : voici le bon ordre.', 'photo-memory.timeout': 'Temps écoulé. Voici le bon ordre.',
    'photo-memory.right': 'Juste', 'photo-memory.wrong': 'Faux', 'photo-memory.empty': 'Pas d’image', 'photo-memory.yourPick': 'Votre choix',
    'photo-memory.over': 'Partie terminée : {n} manches sur {total}', 'photo-memory.overLine': '{n} manches sur {total} réussies.',
    'photo-memory.perfect': 'Montée parfaite', 'photo-memory.perfectLine': 'Les {n} manches réussies !',
  },
  de: {
    'photo-memory.round': 'Runde {n} / {total}', 'photo-memory.images': '{n} Bilder',
    'photo-memory.times': '{m} s zum Einprägen, {r} s zum Sortieren', 'photo-memory.rule': 'Ein Fehler beendet das Spiel.',
    'photo-memory.start': 'Starten', 'photo-memory.loading': 'Bilder werden geladen {n}/{total}',
    'photo-memory.loadError': 'Einige Bilder konnten nicht geladen werden.', 'photo-memory.retry': 'Erneut versuchen',
    'photo-memory.credits': 'Bildnachweise',
    'photo-memory.credits.intro': 'Alle Bilder sind gemeinfrei oder CC0 und stammen von Wikimedia Commons.',
    'photo-memory.credits.author': 'Urheber', 'photo-memory.credits.unknown': 'Unbekannt', 'photo-memory.credits.licence': 'Lizenz',
    'photo-memory.credits.pd': 'Gemeinfrei', 'photo-memory.credits.source': 'Quelle',
    'photo-memory.from': 'Ab Runde starten', 'photo-memory.memorise': 'Reihenfolge einprägen',
    'photo-memory.recall': 'In die richtige Reihenfolge bringen',
    'photo-memory.memoriseHint': 'Wische, nutze die Pfeiltasten oder tippe auf eine Miniatur, um zu einem Bild zu springen.',
    'photo-memory.recallHint': 'Tippe ein Bild an, um es auf den ersten freien Platz oder den gewählten Platz zu legen. Tippe einen belegten Platz an, um sein Bild zurückzunehmen.',
    'photo-memory.position': '{i} / {n}', 'photo-memory.prev': 'Zurück', 'photo-memory.next': 'Weiter',
    'photo-memory.ready': 'Ich bin bereit', 'photo-memory.goto': 'Bild {i}: {name}',
    'photo-memory.slotsLabel': 'Plätze', 'photo-memory.trayLabel': 'Bilder',
    'photo-memory.slotEmpty': 'Platz {i}, leer', 'photo-memory.slotFull': 'Platz {i}: {name}',
    'photo-memory.undo': 'Rückgängig', 'photo-memory.check': 'Prüfen', 'photo-memory.left': 'Verbleibende Zeit', 'photo-memory.hurry': 'Schnell!',
    'photo-memory.say30': 'Noch 30 Sekunden.', 'photo-memory.say10': 'Noch 10 Sekunden.', 'photo-memory.say5': 'Noch 5 Sekunden.',
    'photo-memory.roundCleared': 'Runde {n} geschafft!', 'photo-memory.nextHint': 'Hier läuft keine Zeit: starte, wenn du bereit bist.',
    'photo-memory.failed': 'Nicht ganz: Die richtige Reihenfolge steht unten.', 'photo-memory.timeout': 'Die Zeit ist um. Die richtige Reihenfolge steht unten.',
    'photo-memory.right': 'Richtig', 'photo-memory.wrong': 'Falsch', 'photo-memory.empty': 'Kein Bild', 'photo-memory.yourPick': 'Deine Wahl',
    'photo-memory.over': 'Spiel vorbei: {n} von {total} Runden', 'photo-memory.overLine': '{n} von {total} Runden geschafft.',
    'photo-memory.perfect': 'Perfekter Aufstieg', 'photo-memory.perfectLine': 'Alle {n} Runden geschafft!',
  },
});

/* ---------- pictures ---------- */

const imgUrl = (id) => new URL(`../../../data/photos/img/${id}.webp`, import.meta.url).href;

/* Each picture is fetched and decoded once; a failed one is forgotten so that Retry asks again. */
const pictures = new Map();
function decodePicture(url) {
  if (!pictures.has(url)) {
    const img = new Image();
    img.decoding = 'async';
    const p = new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error(url));
      img.src = url;
    }).then(() => (img.decode ? img.decode().catch(() => {}) : null));
    p.catch(() => pictures.delete(url));
    pictures.set(url, p);
  }
  return pictures.get(url);
}

/** Resolves when every picture of ids is loaded and decoded; onEach(count) runs after each one. */
function preload(ids, onEach) {
  let done = 0;
  return Promise.all(ids.map((id) => decodePicture(imgUrl(id)).then(() => onEach(++done))));
}

/* ---------- helpers ---------- */

/** Countdown text: m:ss, rounded up so that 0:01 is shown until the very end. */
function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const banner = (kind, icon, text) => el('p', { class: `pm-banner pm-banner--${kind}`, role: 'status' },
  el('span', { 'data-icon': icon, 'aria-hidden': 'true' }), el('span', {}, text));

function makeClock() {
  const wrap = el('div', { class: 'pm-clock' });
  const icon = el('span', { class: 'pm-clock__icon', 'data-icon': 'alert', 'aria-hidden': 'true', hidden: true });
  const hurry = el('span', { class: 'pm-clock__hurry', hidden: true }, t('photo-memory.hurry'));
  const text = el('span', { class: 'pm-clock__time' }, '');
  wrap.append(el('span', { class: 'pm-clock__label' }, t('photo-memory.left')), icon, text, hurry);
  return { wrap, icon, hurry, text };
}

/* ---------- game ---------- */

bootGame({
  id: GAME,
  async render(ctx) {
    const daily = ctx.mode === 'daily';
    const photos = await loadJSON('photos/index.json');
    const run = makeRun(photos, ctx.rng); // throws a clear error when the pool is too small
    const byId = new Map(photos.map((p) => [p.id, p]));
    const nameOf = (id) => tx(byId.get(id)?.name) || id;

    const saved = daily ? sanitizeSaved(loadProgress(GAME, ctx.sport, ctx.dateKey), run) : null;
    let cleared = saved?.cleared ?? 0; // rounds cleared, also the index of the round in play
    let over = saved?.over ?? false;
    let skipped = 0; // practice: rounds skipped with the picker (such a run is not shared: it did not clear them)
    let phase = 'ready'; // ready | loading | memorise | recall | judging | end
    let deadline = 0;    // epoch ms of the running phase
    let placed = [];     // recall: photo id per position, or null
    let undoStack = [];
    let selected = null; // recall: the empty position the player picked, or null
    let session = 0;     // bumped on every screen change: late async results are ignored
    let timer = null;
    let heldAt = null;   // when the "What's new" panel stopped the clock
    let clockNode = null;
    let keyNav = null;
    let creditsDlg = null;
    const announced = new Set();
    const stage = el('div', { class: 'pm-stage' });
    const live = el('p', { class: 'sr-only', 'aria-live': 'polite' });
    ctx.root.replaceChildren(el('div', { class: 'pm' }, stage, live));

    const pause = pauseWithPanel({ root: ctx.root, onPause, onResume });

    const round = () => run[cleared];
    const furthest = () => {
      const v = Number(getPref(REACHED_PREF, 1));
      return Number.isInteger(v) ? Math.min(MAX_ROUND, Math.max(1, v)) : 1;
    };
    const reached = (n) => { if (n > furthest()) setPref(REACHED_PREF, n); };

    /** Daily only: the state after each phase change and each placement. */
    function persist() {
      if (!daily) return;
      const active = phase === 'memorise' || phase === 'recall' ? { phase, deadline, placed: placed.slice() } : null;
      saveProgress(GAME, ctx.sport, ctx.dateKey, { cleared, over, active });
    }

    function enter() {
      session += 1;
      stopClock();
      clockNode = null;
      keyNav = null;
      stage.replaceChildren();
      return session;
    }

    /* ----- clock: computed from the deadline, refreshed every 200 ms (background tabs stay right) ----- */

    function startClock(end) {
      stopClock();
      deadline = end;
      announced.clear();
      if (pause.active()) { heldAt = Date.now(); return; }
      timer = setInterval(tick, TICK_MS);
      tick();
    }
    function onPause() {
      if (timer === null) return;
      stopClock();
      heldAt = Date.now();
    }
    function onResume() {
      if (heldAt === null) return;
      deadline += Date.now() - heldAt;
      heldAt = null;
      persist(); // a reload reads the saved deadline
      timer = setInterval(tick, TICK_MS);
      tick();
    }
    function stopClock() {
      clearInterval(timer);
      timer = null;
      heldAt = null;
    }
    function tick() {
      if (!clockNode) return;
      const left = deadline - Date.now();
      clockNode.text.textContent = clock(left);
      const warn = left < 10000;
      clockNode.wrap.classList.toggle('pm-clock--warn', warn);
      clockNode.icon.hidden = !warn;
      clockNode.hurry.hidden = !warn;
      // announcements only at 30, 10 and 5 seconds
      const secs = Math.ceil(Math.max(0, left) / 1000);
      const due = [5, 10, 30].find((at) => secs <= at && !announced.has(at));
      if (due) {
        for (const at of [5, 10, 30]) if (secs <= at) announced.add(at);
        live.textContent = t(`photo-memory.say${due}`);
      }
      if (left <= 0) {
        stopClock();
        onExpire();
      }
    }
    function onExpire() {
      if (phase === 'memorise') {
        const next = resumePhase({ phase: 'memorise', deadline }, Date.now());
        if (next.phase === 'recall') showRecall(next.deadline);
        else judge(true);
        return;
      }
      if (phase === 'recall') judge(true);
    }

    /** The clock bar of a phase (sticky on phones): round, countdown, optional buttons. */
    function bar(...extra) {
      clockNode = makeClock();
      return el('div', { class: 'pm-bar' },
        el('p', { class: 'pm-round counter' }, t('photo-memory.round', { n: cleared + 1, total: MAX_ROUND })),
        clockNode.wrap, ...extra);
    }

    /* ----- screens ----- */

    /** Ready card: loads the pictures of the round, Start stays disabled until they are all decoded. */
    function showReady(message) {
      const s = enter();
      phase = 'ready';
      const total = round().size;
      const status = el('p', { class: 'pm-status', role: 'status' });
      const retry = el('button', { class: 'btn btn--sm', type: 'button', hidden: true }, t('photo-memory.retry'));
      const startBtn = el('button', { class: 'btn btn--primary pm-start', type: 'button', disabled: true }, t('photo-memory.start'));
      startBtn.addEventListener('click', () => { if (!startBtn.disabled) startRound(s); });
      stage.append(el('section', { class: 'panel pm-card' },
        message ? el('div', { class: 'pm-cleared' }, banner('ok', 'check', message), el('p', { class: 'hint' }, t('photo-memory.nextHint'))) : null,
        el('h2', { class: 'pm-title' }, t('photo-memory.round', { n: cleared + 1, total: MAX_ROUND })),
        el('p', {}, t('photo-memory.images', { n: total })),
        el('p', {}, t('photo-memory.times', { m: MEMORISE_MS / 1000, r: RECALL_MS / 1000 })),
        el('p', { class: 'pm-rule' }, t('photo-memory.rule')),
        status, retry,
        daily ? null : roundPicker(),
        el('div', { class: 'pm-actions' }, creditsButton(), startBtn)));
      paintIcons(stage);
      loadRound(s, round().order, status, retry, () => { startBtn.disabled = false; });
    }

    /** Practice only: start from any round up to the furthest one reached + 1. */
    function roundPicker() {
      const top = Math.min(MAX_ROUND, furthest() + 1);
      const select = el('select', { class: 'select pm-select', id: 'pm-from' },
        Array.from({ length: top }, (_, i) => el('option', { value: String(i + 1), selected: i === cleared },
          t('photo-memory.round', { n: i + 1, total: MAX_ROUND }))));
      select.addEventListener('change', () => { cleared = Number(select.value) - 1; skipped = cleared; showReady(); });
      return el('label', { class: 'pm-pick' }, el('span', {}, t('photo-memory.from')), select);
    }

    /** Preloads the pictures; onReady runs once all are decoded, Retry is shown on failure. */
    function loadRound(s, ids, status, retry, onReady) {
      const total = ids.length;
      const show = (n) => { status.textContent = t('photo-memory.loading', { n, total }); };
      const go = () => {
        retry.hidden = true;
        show(0);
        preload(ids, (n) => { if (s === session) show(n); }).then(() => {
          if (s !== session) return;
          status.textContent = '';
          onReady();
        }, () => {
          if (s !== session) return;
          status.textContent = t('photo-memory.loadError');
          retry.hidden = false;
        });
      };
      retry.addEventListener('click', go);
      go();
    }

    function startRound(s) {
      if (s !== session || phase !== 'ready') return;
      showMemorise(Date.now() + MEMORISE_MS);
    }

    /** Memorise: a strip of big pictures (scroll-snap), a thumbnail row, and "I'm ready". */
    function showMemorise(end) {
      const s = enter();
      phase = 'memorise';
      placed = round().order.map(() => null);
      reached(cleared + 1);
      deadline = end;
      persist();
      const ids = round().order;
      const total = ids.length;
      let cur = 0;
      const cards = ids.map((id, i) => el('figure', { class: 'pm-item' },
        el('img', { class: 'pm-img', src: imgUrl(id), alt: nameOf(id), decoding: 'async', draggable: 'false' }),
        el('figcaption', { class: 'pm-cap' }, el('span', { class: 'pm-num' }, String(i + 1)), el('span', { class: 'pm-cap__name' }, nameOf(id)))));
      const strip = el('div', { class: 'pm-strip', tabindex: '0', role: 'region', 'aria-label': t('photo-memory.memorise') }, cards);
      const pos = el('p', { class: 'pm-pos' }, '');
      const prev = el('button', { class: 'btn', type: 'button' }, t('photo-memory.prev'));
      const next = el('button', { class: 'btn', type: 'button' }, t('photo-memory.next'));
      const thumbs = ids.map((id, i) => el('button', { class: 'pm-thumb', type: 'button', 'aria-label': t('photo-memory.goto', { i: i + 1, name: nameOf(id) }) },
        el('img', { class: 'pm-thumb__img', src: imgUrl(id), alt: '', decoding: 'async', draggable: 'false' })));
      const ready = el('button', { class: 'btn btn--primary pm-ready', type: 'button' }, t('photo-memory.ready'));

      const setCur = (i) => {
        cur = i;
        pos.textContent = t('photo-memory.position', { i: i + 1, n: total });
        prev.disabled = i === 0;
        next.disabled = i === total - 1;
        thumbs.forEach((b, k) => { if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      };
      const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const goTo = (i) => {
        const j = Math.min(total - 1, Math.max(0, i));
        const c = cards[j];
        strip.scrollTo({ left: c.offsetLeft - (strip.clientWidth - c.offsetWidth) / 2, behavior: reduced() ? 'auto' : 'smooth' });
        setCur(j);
      };
      strip.addEventListener('scroll', () => {
        const mid = strip.scrollLeft + strip.clientWidth / 2;
        let best = 0;
        let gap = Infinity;
        cards.forEach((c, i) => {
          const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid);
          if (d < gap) { gap = d; best = i; }
        });
        if (best !== cur) setCur(best);
      }, { passive: true });
      prev.addEventListener('click', () => goTo(cur - 1));
      next.addEventListener('click', () => goTo(cur + 1));
      thumbs.forEach((b, i) => b.addEventListener('click', () => goTo(i)));
      ready.addEventListener('click', () => { if (s === session && phase === 'memorise') showRecall(Date.now() + RECALL_MS); });
      keyNav = { go: goTo, cur: () => cur, total };

      stage.append(el('section', { class: 'pm-screen' },
        bar(),
        el('h2', { class: 'pm-title' }, t('photo-memory.memorise')),
        el('p', { class: 'hint' }, t('photo-memory.memoriseHint')),
        el('div', { class: 'pm-strip-wrap' }, strip),
        el('div', { class: 'pm-nav' }, prev, pos, next),
        el('div', { class: 'pm-thumbs' }, thumbs),
        el('div', { class: 'pm-actions' }, ready)));
      setCur(0);
      paintIcons(stage);
      stage.scrollIntoView({ block: 'start' }); // the clock runs: no time to lose scrolling past the header
      startClock(end);
    }

    /** Recall: numbered empty positions above, the shuffled pictures below. The tray keeps every picture's place. */
    function showRecall(end) {
      enter();
      phase = 'recall';
      undoStack = [];
      selected = null;
      deadline = end;
      persist();
      const r = round();
      const slots = r.order.map((_, i) => {
        const img = el('img', { class: 'pm-slot__img', alt: '', draggable: 'false', hidden: true });
        const b = el('button', { class: 'pm-slot', type: 'button' }, el('span', { class: 'pm-slot__n', 'aria-hidden': 'true' }, String(i + 1)), img);
        b.addEventListener('click', () => slotTap(i));
        return { b, img };
      });
      const tiles = r.shuffled.map((id) => {
        const b = el('button', { class: 'pm-tile', type: 'button', 'aria-label': nameOf(id) },
          el('img', { class: 'pm-tile__img', src: imgUrl(id), alt: '', decoding: 'async', draggable: 'false' }));
        b.addEventListener('click', () => place(id));
        return { id, b };
      });
      const undo = el('button', { class: 'btn btn--sm', type: 'button' }, t('photo-memory.undo'));
      const check = el('button', { class: 'btn btn--primary btn--sm pm-check', type: 'button' }, t('photo-memory.check'));
      undo.addEventListener('click', () => {
        if (phase !== 'recall' || !undoStack.length) return;
        placed = undoStack.pop();
        selected = null;
        persist();
        paint();
      });
      check.addEventListener('click', () => {
        if (phase === 'recall' && placed.every((x) => x != null)) judge(false);
      });

      function pushUndo() {
        undoStack.push(placed.slice());
        if (undoStack.length > 200) undoStack.shift();
      }
      /** A tap on a picture: fills the selected empty position, else the first empty one. */
      function place(id) {
        if (phase !== 'recall' || placed.includes(id)) return;
        const slot = selected != null && placed[selected] == null ? selected : placed.indexOf(null);
        if (slot < 0) return;
        pushUndo();
        placed[slot] = id;
        selected = null;
        persist();
        paint();
      }
      /** A tap on a position: a filled one gives its picture back; an empty one is selected. */
      function slotTap(i) {
        if (phase !== 'recall') return;
        if (placed[i] != null) {
          pushUndo();
          placed[i] = null;
          selected = null;
          persist();
        } else {
          selected = selected === i ? null : i;
        }
        paint();
      }
      function paint() {
        slots.forEach(({ b, img }, i) => {
          const id = placed[i];
          const filled = id != null;
          b.classList.toggle('pm-slot--filled', filled);
          b.classList.toggle('pm-slot--sel', selected === i);
          if (filled) {
            img.src = imgUrl(id);
            img.hidden = false;
            b.removeAttribute('aria-pressed');
            b.setAttribute('aria-label', t('photo-memory.slotFull', { i: i + 1, name: nameOf(id) }));
          } else {
            img.hidden = true;
            b.setAttribute('aria-pressed', String(selected === i));
            b.setAttribute('aria-label', t('photo-memory.slotEmpty', { i: i + 1 }));
          }
        });
        tiles.forEach(({ id, b }) => { b.hidden = placed.includes(id); });
        check.disabled = placed.some((x) => x == null);
        undo.disabled = !undoStack.length;
      }

      stage.append(el('section', { class: 'pm-screen' },
        bar(el('div', { class: 'pm-bar__actions' }, undo, check)),
        el('h2', { class: 'pm-title' }, t('photo-memory.recall')),
        el('p', { class: 'hint' }, t('photo-memory.recallHint')),
        el('div', { class: 'pm-slots', role: 'group', 'aria-label': t('photo-memory.slotsLabel') }, slots.map((x) => x.b)),
        el('div', { class: 'pm-tray', role: 'group', 'aria-label': t('photo-memory.trayLabel') },
          tiles.map(({ b }) => el('div', { class: 'pm-cell' }, b)))));
      paint();
      paintIcons(stage);
      stage.scrollIntoView({ block: 'start' }); // the clock runs: no time to lose scrolling past the header
      startClock(end);
    }

    /** Judged once: Check and the clock's end cannot both count. */
    function judge(timedOut) {
      if (phase !== 'recall' && phase !== 'memorise') return;
      phase = 'judging';
      stopClock();
      const res = checkOrder(round().order, placed);
      if (res.perfect) {
        cleared += 1;
        if (isPerfect(cleared)) {
          over = true;
          persist();
          showFinal(t('photo-memory.roundCleared', { n: cleared }));
          ctx.finish(resultFor());
          return;
        }
        persist();
        showReady(t('photo-memory.roundCleared', { n: cleared }));
        return;
      }
      over = true;
      persist();
      showReveal(res, timedOut);
      ctx.finish(resultFor());
    }

    /** Round failed: the right order, with a check or a cross and a colour for every position. */
    function showReveal(res, timedOut) {
      enter();
      phase = 'end';
      const rows = round().order.map((id, i) => {
        const ok = res.marks[i];
        const pick = placed[i];
        const state = ok ? t('photo-memory.right') : (pick == null ? t('photo-memory.empty') : t('photo-memory.wrong'));
        return el('li', { class: `pm-row ${ok ? 'pm-row--ok' : 'pm-row--bad'}` },
          el('span', { class: 'pm-row__pos' }, String(i + 1)),
          el('span', { class: 'pm-row__mark', 'data-icon': ok ? 'check' : 'x', 'aria-hidden': 'true' }),
          el('img', { class: 'pm-row__img', src: imgUrl(id), alt: '', decoding: 'async' }),
          el('div', { class: 'pm-row__text' },
            el('span', { class: 'pm-row__state' }, state),
            el('span', { class: 'pm-row__name' }, nameOf(id)),
            !ok && pick != null ? el('span', { class: 'pm-row__yours' }, `${t('photo-memory.yourPick')}: ${nameOf(pick)}`) : null),
          !ok && pick != null ? el('img', { class: 'pm-row__img pm-row__img--mine', src: imgUrl(pick), alt: '', decoding: 'async' }) : null);
      });
      stage.append(el('section', { class: 'panel pm-card' },
        banner('bad', 'x', timedOut ? t('photo-memory.timeout') : t('photo-memory.failed')),
        el('h2', { class: 'pm-title' }, t('photo-memory.round', { n: cleared + 1, total: MAX_ROUND })),
        el('ol', { class: 'pm-rows' }, rows),
        el('div', { class: 'pm-actions' }, creditsButton())));
      paintIcons(stage);
    }

    /** The final state of a run: perfect, or over. */
    function showFinal(message) {
      enter();
      phase = 'end';
      const res = resultFor();
      stage.append(el('section', { class: 'panel pm-card' },
        message ? banner('ok', 'check', message) : null,
        el('h2', { class: 'pm-title' }, res.title),
        res.summary,
        el('div', { class: 'pm-actions' }, creditsButton())));
      paintIcons(stage);
    }

    /** Reload of a daily run: the clock keeps its deadline; pictures are loaded first. */
    function resume(active) {
      const s = enter();
      phase = 'loading';
      const status = el('p', { class: 'pm-status', role: 'status' });
      const retry = el('button', { class: 'btn btn--sm', type: 'button', hidden: true }, t('photo-memory.retry'));
      stage.append(el('section', { class: 'panel pm-card' }, el('div', { class: 'loading' }, el('div', { class: 'spinner' })), status, retry));
      loadRound(s, round().order, status, retry, () => {
        const next = resumePhase(active, Date.now());
        if (next.phase === 'memorise') { showMemorise(next.deadline); return; }
        placed = active.phase === 'recall' ? active.placed.slice() : round().order.map(() => null);
        // a recall that ran out while the page was closed: the clock judges at once
        showRecall(next.phase === 'recall' ? next.deadline : Date.now());
      });
    }

    /* ----- result and credits ----- */

    function resultFor() {
      const perfect = isPerfect(cleared);
      return {
        won: isWon(cleared),
        score: cleared,
        numeric: cleared,
        higherIsBetter: true,
        title: perfect ? t('photo-memory.perfect') : t('photo-memory.over', { n: cleared, total: MAX_ROUND }),
        summary: el('div', { class: 'pm-summary' },
          el('p', { class: 'pm-summary__line' }, perfect
            ? t('photo-memory.perfectLine', { n: MAX_ROUND })
            : t('photo-memory.overLine', { n: cleared, total: MAX_ROUND }))),
        shareText: skipped ? null : shareText({ puzzleNo: ctx.puzzleNo, cleared }),
      };
    }

    function creditsButton() {
      const b = el('button', { class: 'btn btn--ghost btn--sm', type: 'button' }, t('photo-memory.credits'));
      b.addEventListener('click', openCredits);
      return b;
    }

    function creditItem(p) {
      const c = p.credit ?? {};
      const author = !c.author || c.author === 'Unknown' ? t('photo-memory.credits.unknown') : c.author;
      const licence = !c.licence || /^public domain$/i.test(c.licence) ? t('photo-memory.credits.pd') : c.licence;
      return el('li', { class: 'pm-credit' },
        el('p', { class: 'pm-credit__name' }, tx(p.name)),
        el('p', { class: 'pm-credit__meta' }, `${t('photo-memory.credits.author')}: ${author}`),
        el('p', { class: 'pm-credit__meta' }, `${t('photo-memory.credits.licence')}: `,
          c.licenceUrl ? el('a', { href: c.licenceUrl, target: '_blank', rel: 'noopener' }, licence) : licence),
        c.source ? el('a', { class: 'pm-credit__link', href: c.source, target: '_blank', rel: 'noopener' }, t('photo-memory.credits.source')) : null);
    }

    function openCredits() {
      creditsDlg?.remove();
      const close = el('button', { class: 'btn btn--ghost', type: 'button' }, t('close'));
      const dlg = el('dialog', { class: 'sheet pm-credits', 'aria-labelledby': 'pm-credits-title' },
        el('h2', { class: 'sheet__title', id: 'pm-credits-title' }, t('photo-memory.credits')),
        el('p', { class: 'sheet__body' }, t('photo-memory.credits.intro')),
        el('ul', { class: 'pm-credits__list' }, photos.map(creditItem)),
        el('div', { class: 'sheet__actions' }, close));
      close.addEventListener('click', () => dlg.close());
      dlg.addEventListener('close', () => dlg.remove());
      creditsDlg = dlg;
      document.body.append(dlg);
      dlg.showModal();
    }

    /* ----- keys: arrows, Home and End in the memorise strip ----- */

    const onKey = (e) => {
      if (!keyNav || phase !== 'memorise' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      const i = keyNav.cur();
      if (e.key === 'ArrowLeft') { e.preventDefault(); keyNav.go(i - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); keyNav.go(i + 1); }
      else if (e.key === 'Home') { e.preventDefault(); keyNav.go(0); }
      else if (e.key === 'End') { e.preventDefault(); keyNav.go(keyNav.total - 1); }
    };
    window.addEventListener('keydown', onKey);

    /* ----- start ----- */

    if (saved?.over) {
      showFinal(null);
      ctx.showFinished(resultFor());
    } else if (saved?.active) {
      resume(saved.active);
    } else {
      showReady();
    }

    return () => {
      session += 1; // late preloads do nothing
      pause.stop();
      stopClock();
      window.removeEventListener('keydown', onKey);
      creditsDlg?.remove();
      creditsDlg = null;
    };
  },
});
