/* "Higher or lower": the left card shows its value, the right one hides it. Higher or lower? Correct → the right card
   slides left and a new one comes in. The first mistake ends the run. Daily: at most 30 pairs, saved after each answer. */

import { bootGame } from '../../ui/shell.js';
import { el, setVars } from '../../ui/dom.js';
import { flag, countryName } from '../../ui/badge.js';
import { t, addStrings, getLang } from '../../engine/i18n.js';
import { loadSport } from '../../engine/data.js';
import { loadProgress, saveProgress, getStats } from '../../engine/storage.js';
import { hashString } from '../../engine/seed.js';
import { paintIcons } from '../../icons.js';
import { sportById } from '../../registry.js';
import { createRun, isCorrect, isWon, isPerfect, shareText, DAILY_LENGTH } from './logic.js';

const GAME = 'higher-lower';
const REVEAL_MS = 650;
const SLIDE_MS = 450;
const END_MS = 1100;
const PALETTE = [['#3554d6', '#ffffff'], ['#c9551b', '#ffffff'], ['#1f8a4c', '#ffffff'], ['#8a5a00', '#ffffff'],
  ['#2f6fd6', '#ffffff'], ['#7d4bd6', '#ffffff'], ['#0f766e', '#ffffff'], ['#be185d', '#ffffff']];

addStrings({
  en: {
    'higher-lower.higher': 'Higher', 'higher-lower.lower': 'Lower', 'higher-lower.streak': 'Streak {n}', 'higher-lower.best': 'Best {n}',
    'higher-lower.now': 'now',
    'higher-lower.hint': 'Equal values count as right. Keys: ↑ higher, ↓ lower.',
    'higher-lower.right': 'Right!', 'higher-lower.wrong': 'Wrong: it was {value}.',
    'higher-lower.over': 'Run over at a streak of {n}.', 'higher-lower.perfect': 'Perfect: all {n} right!',
    'higher-lower.m.nba-titles': 'Who has more NBA titles?', 'higher-lower.m.nba-mvp': 'Who has more MVP awards?',
    'higher-lower.m.nba-allstar': 'Who has more All-Star selections?', 'higher-lower.m.nba-points': 'Who scored more career points?',
    'higher-lower.m.nba-height': 'Who is taller?', 'higher-lower.m.fb-ballon': 'Who has more Ballon d’Or awards?',
    'higher-lower.m.fb-clubs': 'Who has played for more clubs?', 'higher-lower.m.fb-trophies': 'Who has won more trophies?',
    'higher-lower.m.fb-goals': 'Who has scored more league goals?', 'higher-lower.m.fb-apps': 'Who has more league appearances?',
    'higher-lower.m.fb-caps': 'Who has more international caps?', 'higher-lower.m.age': 'Who is older?',
    'higher-lower.m.lol-worlds': 'Who has more Worlds titles?', 'higher-lower.m.lol-worlds-app': 'Who has been to more Worlds?',
    'higher-lower.m.lol-regional': 'Who has more regional titles?', 'higher-lower.m.lol-years': 'Who has been active longer?',
    'higher-lower.m.oly-medals': 'Who has won more medals?', 'higher-lower.m.oly-golds': 'Who has more Olympic golds?',
    'higher-lower.m.oly-editions': 'Who has been to more Games?',
    'higher-lower.u.titles': 'titles', 'higher-lower.u.awards': 'awards', 'higher-lower.u.selections': 'selections',
    'higher-lower.u.points': 'points', 'higher-lower.u.cm': 'cm', 'higher-lower.u.clubs': 'clubs', 'higher-lower.u.goals': 'goals',
    'higher-lower.u.matches': 'matches', 'higher-lower.u.caps': 'caps', 'higher-lower.u.years': 'years', 'higher-lower.u.events': 'events',
    'higher-lower.u.medals': 'medals', 'higher-lower.u.golds': 'golds', 'higher-lower.u.games': 'Games',
  },
  fr: {
    'higher-lower.higher': 'Plus', 'higher-lower.lower': 'Moins', 'higher-lower.streak': 'Série {n}', 'higher-lower.best': 'Record {n}',
    'higher-lower.now': 'auj.',
    'higher-lower.hint': 'Une égalité compte comme juste. Touches : ↑ plus, ↓ moins.',
    'higher-lower.right': 'Juste !', 'higher-lower.wrong': 'Raté : c’était {value}.',
    'higher-lower.over': 'Partie terminée à {n} de suite.', 'higher-lower.perfect': 'Parfait : les {n} bonnes réponses !',
    'higher-lower.m.nba-titles': 'Qui a le plus de titres NBA ?', 'higher-lower.m.nba-mvp': 'Qui a le plus de trophées de MVP ?',
    'higher-lower.m.nba-allstar': 'Qui a été le plus souvent All-Star ?', 'higher-lower.m.nba-points': 'Qui a marqué le plus de points en carrière ?',
    'higher-lower.m.nba-height': 'Qui est le plus grand ?', 'higher-lower.m.fb-ballon': 'Qui a le plus de Ballons d’Or ?',
    'higher-lower.m.fb-clubs': 'Qui a joué pour le plus de clubs ?', 'higher-lower.m.fb-trophies': 'Qui a remporté le plus de trophées ?',
    'higher-lower.m.fb-goals': 'Qui a marqué le plus de buts en championnat ?', 'higher-lower.m.fb-apps': 'Qui a le plus de matchs de championnat ?',
    'higher-lower.m.fb-caps': 'Qui a le plus de sélections ?', 'higher-lower.m.age': 'Qui est le plus âgé ?',
    'higher-lower.m.lol-worlds': 'Qui a le plus de titres aux Worlds ?', 'higher-lower.m.lol-worlds-app': 'Qui a participé à plus de Worlds ?',
    'higher-lower.m.lol-regional': 'Qui a le plus de titres régionaux ?', 'higher-lower.m.lol-years': 'Qui est actif depuis le plus longtemps ?',
    'higher-lower.m.oly-medals': 'Qui a remporté le plus de médailles ?', 'higher-lower.m.oly-golds': 'Qui a le plus d’or olympiques ?',
    'higher-lower.m.oly-editions': 'Qui a participé à plus de Jeux ?',
    'higher-lower.u.titles': 'titres', 'higher-lower.u.awards': 'trophées', 'higher-lower.u.selections': 'sélections',
    'higher-lower.u.points': 'points', 'higher-lower.u.cm': 'cm', 'higher-lower.u.clubs': 'clubs', 'higher-lower.u.goals': 'buts',
    'higher-lower.u.matches': 'matchs', 'higher-lower.u.caps': 'sélections', 'higher-lower.u.years': 'ans', 'higher-lower.u.events': 'éditions',
    'higher-lower.u.medals': 'médailles', 'higher-lower.u.golds': 'ors', 'higher-lower.u.games': 'Jeux',
  },
  de: {
    'higher-lower.higher': 'Höher', 'higher-lower.lower': 'Tiefer', 'higher-lower.streak': 'Serie {n}', 'higher-lower.best': 'Rekord {n}',
    'higher-lower.now': 'heute',
    'higher-lower.hint': 'Gleiche Werte zählen als richtig. Tasten: ↑ höher, ↓ tiefer.',
    'higher-lower.right': 'Richtig!', 'higher-lower.wrong': 'Falsch: es waren {value}.',
    'higher-lower.over': 'Spiel vorbei bei einer Serie von {n}.', 'higher-lower.perfect': 'Perfekt: alle {n} richtig!',
    'higher-lower.m.nba-titles': 'Wer hat mehr NBA-Titel?', 'higher-lower.m.nba-mvp': 'Wer hat mehr MVP-Auszeichnungen?',
    'higher-lower.m.nba-allstar': 'Wer war öfter All-Star?', 'higher-lower.m.nba-points': 'Wer hat mehr Karrierepunkte erzielt?',
    'higher-lower.m.nba-height': 'Wer ist größer?', 'higher-lower.m.fb-ballon': 'Wer hat mehr Ballon d’Or gewonnen?',
    'higher-lower.m.fb-clubs': 'Wer hat für mehr Vereine gespielt?', 'higher-lower.m.fb-trophies': 'Wer hat mehr Titel gewonnen?',
    'higher-lower.m.fb-goals': 'Wer hat mehr Ligatore erzielt?', 'higher-lower.m.fb-apps': 'Wer hat mehr Ligaspiele?',
    'higher-lower.m.fb-caps': 'Wer hat mehr Länderspiele?', 'higher-lower.m.age': 'Wer ist älter?',
    'higher-lower.m.lol-worlds': 'Wer hat mehr Worlds-Titel?', 'higher-lower.m.lol-worlds-app': 'Wer war bei mehr Worlds dabei?',
    'higher-lower.m.lol-regional': 'Wer hat mehr regionale Titel?', 'higher-lower.m.lol-years': 'Wer ist länger aktiv?',
    'higher-lower.m.oly-medals': 'Wer hat mehr Medaillen gewonnen?', 'higher-lower.m.oly-golds': 'Wer hat mehr Olympiagold?',
    'higher-lower.m.oly-editions': 'Wer war bei mehr Spielen dabei?',
    'higher-lower.u.titles': 'Titel', 'higher-lower.u.awards': 'Auszeichnungen', 'higher-lower.u.selections': 'Nominierungen',
    'higher-lower.u.points': 'Punkte', 'higher-lower.u.cm': 'cm', 'higher-lower.u.clubs': 'Vereine', 'higher-lower.u.goals': 'Tore',
    'higher-lower.u.matches': 'Spiele', 'higher-lower.u.caps': 'Länderspiele', 'higher-lower.u.years': 'Jahre', 'higher-lower.u.events': 'Turniere',
    'higher-lower.u.medals': 'Medaillen', 'higher-lower.u.golds': 'Gold', 'higher-lower.u.games': 'Spiele',
  },
});

/* ---------- visuals ---------- */

function initials(name) {
  const words = String(name).replace(/[^\p{L}\s'-]/gu, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const s = words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[words.length - 1][0];
  return s.toUpperCase();
}

function avatar(entry) {
  const [c1, c2] = PALETTE[hashString(entry.id) % PALETTE.length];
  return setVars(el('span', { class: 'monogram monogram--lg', 'aria-hidden': 'true' }, initials(entry.name)), { '--c1': c1, '--c2': c2 });
}

const formatValue = (v) => Number(v).toLocaleString(getLang());

/** Career line of a card: seasons, positions and clubs (the first three clubs, then how many more). */
function careerNodes(career) {
  if (!career) return [];
  const years = career.to == null ? `${career.from}–${t('higher-lower.now')}`
    : (career.to === career.from ? `${career.from}` : `${career.from}–${career.to}`);
  const clubs = career.clubs.slice(0, 3);
  const more = career.clubs.length - clubs.length;
  const lines = [el('p', { class: 'hl-career__years' }, years)];
  if (career.positions.length) lines.push(el('p', { class: 'hl-career__pos' }, career.positions.join(' · ')));
  if (clubs.length) lines.push(el('p', { class: 'hl-career__clubs' }, clubs.join(', ') + (more > 0 ? ` +${more}` : '')));
  return [el('div', { class: 'hl-career' }, lines)];
}

/** One card. revealed: the value is shown (left card, or the right card after the answer). */
function card(entry, metric, revealed) {
  const lang = getLang();
  const value = revealed
    ? el('strong', { class: 'hl-value' }, formatValue(entry.value))
    : el('strong', { class: 'hl-value hl-value--hidden' }, '?');
  return el('article', { class: 'card hl-card' },
    avatar(entry),
    el('h3', { class: 'hl-name' }, entry.name),
    el('p', { class: 'hl-meta' }, entry.nationality
      ? el('span', { class: 'hl-country' }, flag(entry.nationality), el('span', {}, countryName(entry.nationality, lang)))
      : ''),
    ...careerNodes(entry.career),
    el('div', { class: 'hl-stat' }, value, el('span', { class: 'hl-unit' }, t(metric.unit))));
}

/* ---------- game ---------- */

bootGame({
  id: GAME,
  async render(ctx) {
    const data = await loadSport(ctx.sport);
    const refYear = Number(ctx.dateKey.slice(0, 4));
    const editions = data.extra?.editions ? [...data.extra.editions.values()] : [];
    const run = createRun({
      players: data.players, sport: ctx.sport, mode: ctx.mode, rng: ctx.rng, refYear, editions, teamById: data.teamById,
    });
    if (!run) throw new Error(`${GAME}: not enough ${ctx.sport} data`);
    const daily = ctx.mode === 'daily';
    const { metric } = run;
    const sportName = sportById(ctx.sport)?.name.en ?? ctx.sport;
    const bestBefore = getStats(GAME, ctx.sport).best ?? 0;

    // entries[i] is the i-th player of the chain; the run is replayed from the rng, so a reload gives the same chain.
    const entries = [];
    const entry = (i) => { while (entries.length <= i) entries.push(run.next()); return entries[i]; };

    const saved = daily ? loadProgress(GAME, ctx.sport, ctx.dateKey) : null;
    const restored = saved && Number.isInteger(saved.streak) && saved.streak >= 0 && saved.streak <= DAILY_LENGTH;

    const streakEl = el('span', { class: 'counter' });
    const bestEl = el('span', { class: 'counter' });
    const feedback = el('p', { class: 'hl-feedback', role: 'status' });
    const rail = el('div', { class: 'hl-rail' });
    const view = el('div', { class: 'hl-view' }, rail);
    const btnHigher = el('button', { class: 'btn btn--primary hl-btn', type: 'button', 'data-dir': 'higher' }, el('span', { 'data-icon': 'up' }), t('higher-lower.higher'));
    const btnLower = el('button', { class: 'btn hl-btn', type: 'button', 'data-dir': 'lower' }, el('span', { 'data-icon': 'down' }), t('higher-lower.lower'));

    ctx.root.replaceChildren(el('div', { class: 'hl' },
      el('section', { class: 'panel hl-head' },
        el('h2', { class: 'hl-title' }, t(metric.title)),
        el('div', { class: 'hl-counters' }, streakEl, bestEl)),
      view,
      el('div', { class: 'hl-actions' }, btnHigher, btnLower),
      feedback,
      el('p', { class: 'hint' }, t('higher-lower.hint'))));

    let streak = restored ? saved.streak : 0;
    let locked = false;
    let over = false;
    let timerId = null;

    const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const sideBySide = () => globalThis.matchMedia?.('(min-width: 600px)').matches;

    function slot(node, spare = false) { return el('div', { class: spare ? 'hl-slot hl-slot--spare' : 'hl-slot' }, node); }

    /** Left = entry(streak) revealed, right = entry(streak + 1) hidden, next = entry(streak + 2) (off-view on desktop). */
    function drawDuel() {
      rail.replaceChildren(
        slot(card(entry(streak), metric, true)),
        slot(card(entry(streak + 1), metric, false)),
        slot(card(entry(streak + 2), metric, false), true));
    }

    /** Final pair of a finished run: the last right card (the wrong one, or the 30th) is revealed too. */
    function drawFinal() {
      rail.replaceChildren(
        slot(card(entry(streak), metric, true)),
        slot(card(entry(streak + 1), metric, true)));
    }

    function drawCounters() {
      streakEl.textContent = t('higher-lower.streak', { n: streak });
      bestEl.textContent = t('higher-lower.best', { n: Math.max(bestBefore, streak) });
    }

    function setButtons(disabled) {
      for (const b of [btnHigher, btnLower]) {
        if (disabled) b.setAttribute('aria-disabled', 'true');
        else b.removeAttribute('aria-disabled');
      }
    }

    function guess(choice) {
      if (locked || over) return;
      locked = true;
      setButtons(true);
      const left = entry(streak);
      const right = entry(streak + 1);
      const ok = isCorrect(choice, left, right);

      // reveal the right card
      const shown = rail.children[1]?.querySelector('.hl-card');
      if (shown) {
        const stat = shown.querySelector('.hl-stat');
        stat.replaceChildren(el('strong', { class: 'hl-value' }, formatValue(right.value)), el('span', { class: 'hl-unit' }, t(metric.unit)));
        shown.classList.add(ok ? 'cell--ok' : 'cell--bad');
      }
      feedback.replaceChildren(
        el('span', { class: 'hl-feedback__icon', 'data-icon': ok ? 'check' : 'x', 'aria-hidden': 'true' }),
        el('span', {}, ok ? t('higher-lower.right') : t('higher-lower.wrong', { value: formatValue(right.value) })));
      paintIcons(feedback);

      if (ok) {
        streak += 1;
        if (daily) saveProgress(GAME, ctx.sport, ctx.dateKey, { streak, over: false });
        drawCounters();
        if (isPerfect(streak, ctx.mode)) { setTimeout(() => end(), reduced() ? 0 : REVEAL_MS); return; }
        timerId = setTimeout(nextRound, reduced() ? 0 : REVEAL_MS);
      } else {
        over = true;
        if (daily) saveProgress(GAME, ctx.sport, ctx.dateKey, { streak, over: true });
        timerId = setTimeout(end, reduced() ? 0 : END_MS);
      }
    }

    /** Right card slides left (desktop) and a new card appears; on phones the new card just appears. */
    function nextRound() {
      timerId = null;
      feedback.replaceChildren();
      const slide = sideBySide() && !reduced();
      if (slide) {
        rail.classList.add('hl-rail--shift');
        timerId = setTimeout(() => {
          timerId = null;
          drawDuel();
          rail.classList.remove('hl-rail--shift');
          locked = false;
          setButtons(false);
        }, SLIDE_MS);
      } else {
        drawDuel();
        locked = false;
        setButtons(false);
      }
    }

    function resultFor() {
      const won = isWon(streak);
      const best = Math.max(bestBefore, streak);
      const perfect = isPerfect(streak, ctx.mode);
      const summary = el('div', { class: 'hl-summary' },
        el('p', { class: 'hl-summary__line' }, perfect ? t('higher-lower.perfect', { n: streak }) : t('higher-lower.over', { n: streak })),
        el('p', { class: 'counter' }, t('higher-lower.best', { n: best })));
      return {
        won,
        score: streak,
        numeric: streak,
        higherIsBetter: true,
        summary,
        shareText: shareText({ sport: sportName, puzzleNo: ctx.puzzleNo, streak }),
      };
    }

    function end() {
      over = true;
      locked = true;
      setButtons(true);
      ctx.finish(resultFor());
    }

    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      if (e.key === 'ArrowUp') { e.preventDefault(); guess('higher'); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); guess('lower'); }
    };
    window.addEventListener('keydown', onKey);
    btnHigher.addEventListener('click', () => guess('higher'));
    btnLower.addEventListener('click', () => guess('lower'));

    if (restored && saved.over) {
      // finished daily run: show the final state again, without recording it
      streak = saved.streak;
      over = true;
      drawCounters();
      drawFinal();
      setButtons(true);
      ctx.showFinished(resultFor());
      return () => window.removeEventListener('keydown', onKey);
    }

    drawCounters();
    drawDuel();
    paintIcons(rail);

    return () => {
      window.removeEventListener('keydown', onKey);
      clearTimeout(timerId);
    };
  },
});
