/* "Which one?": 10 quick rounds, 12 seconds each. Tap a card or press 1–4. Daily progress is saved after each answer. */

import { bootGame } from '../../ui/shell.js';
import { el, setVars } from '../../ui/dom.js';
import { teamBadge, flag, countryName } from '../../ui/badge.js';
import { t, addStrings, getLang } from '../../engine/i18n.js';
import { loadSport } from '../../engine/data.js';
import { loadProgress, saveProgress } from '../../engine/storage.js';
import { hashString } from '../../engine/seed.js';
import { paintIcons } from '../../icons.js';
import { sportById } from '../../registry.js';
import { buildRounds, ROUNDS } from './questions.js';
import { TIME_LIMIT_MS, isWon, scoreOf, shareText, shareSquares } from './logic.js';
import { pauseWithPanel } from '../../ui/panel-pause.js';

const GAME = 'league-pick';
const TICK_MS = 100;
const NEXT_MS = 900;
const WARN_MS = 4000;
const PALETTE = [['#3554d6', '#ffffff'], ['#c9551b', '#ffffff'], ['#1f8a4c', '#ffffff'], ['#8a5a00', '#ffffff'],
  ['#2f6fd6', '#ffffff'], ['#7d4bd6', '#ffffff'], ['#0f766e', '#ffffff'], ['#be185d', '#ffffff']];

addStrings({
  en: {
    'league-pick.q.club-league': 'Which league is this club in?',
    'league-pick.q.player-league': 'Where did they play the most seasons?',
    'league-pick.q.player-nat': 'Which country are they from?',
    'league-pick.q.club-country': 'Which country is this club in?',
    'league-pick.q.team-conf': 'Which conference is this team in?',
    'league-pick.q.team-div': 'Which division is this team in?',
    'league-pick.q.player-team': 'Which team did they play for the most seasons?',
    'league-pick.q.player-pos': 'What is their position?',
    'league-pick.q.team-region': 'Which region is this team from?',
    'league-pick.q.player-role': 'Which role did they play?',
    'league-pick.q.athlete-country': 'Which country do they compete for?',
    'league-pick.q.athlete-sport': 'Which sport do they compete in?',
    'league-pick.q.edition-city': 'Which city hosted these Games?',
    'league-pick.q.city-year': 'In which year did {city} host the Games?',
    'league-pick.conf.east': 'East', 'league-pick.conf.west': 'West',
    'league-pick.div.atlantic': 'Atlantic', 'league-pick.div.central': 'Central', 'league-pick.div.southeast': 'Southeast',
    'league-pick.div.northwest': 'Northwest', 'league-pick.div.pacific': 'Pacific', 'league-pick.div.southwest': 'Southwest',
    'league-pick.pos.G': 'Guard', 'league-pick.pos.F': 'Forward', 'league-pick.pos.C': 'Center',
    'league-pick.role.top': 'Top', 'league-pick.role.jungle': 'Jungle', 'league-pick.role.mid': 'Mid',
    'league-pick.role.bot': 'Bot', 'league-pick.role.support': 'Support',
    'league-pick.sport.athletics': 'Athletics', 'league-pick.sport.swimming': 'Swimming', 'league-pick.sport.gymnastics': 'Gymnastics',
    'league-pick.sport.cycling': 'Cycling', 'league-pick.sport.rowing': 'Rowing', 'league-pick.sport.boxing': 'Boxing',
    'league-pick.sport.fencing': 'Fencing', 'league-pick.sport.wrestling': 'Wrestling', 'league-pick.sport.sailing': 'Sailing',
    'league-pick.sport.equestrian': 'Equestrian', 'league-pick.sport.judo': 'Judo', 'league-pick.sport.tennis': 'Tennis',
    'league-pick.season.summer': 'Summer Games', 'league-pick.season.winter': 'Winter Games',
    'league-pick.round': 'Round {n} of {total}', 'league-pick.score': '{pts} pts',
    'league-pick.timer': '{s} s', 'league-pick.timerLabel': 'Time left',
    'league-pick.keys': 'Press 1–4 or tap an answer.',
    'league-pick.rule': 'A correct answer is worth 100 to 200 points: the faster, the more.',
    'league-pick.right': 'Correct!', 'league-pick.wrong': 'Not quite: it was {answer}.',
    'league-pick.timeout': 'Time is up: it was {answer}.', 'league-pick.result': '{correct} of {total} correct · {pts} points',
  },
  fr: {
    'league-pick.q.club-league': 'Dans quelle ligue joue ce club ?',
    'league-pick.q.player-league': 'Dans quel championnat a-t-il joué le plus de saisons ?',
    'league-pick.q.player-nat': 'De quel pays vient-il ?',
    'league-pick.q.club-country': 'Dans quel pays se trouve ce club ?',
    'league-pick.q.team-conf': 'Dans quelle conférence joue cette équipe ?',
    'league-pick.q.team-div': 'Dans quelle division joue cette équipe ?',
    'league-pick.q.player-team': 'Avec quelle équipe a-t-il joué le plus de saisons ?',
    'league-pick.q.player-pos': 'Quel est son poste ?',
    'league-pick.q.team-region': 'De quelle région vient cette équipe ?',
    'league-pick.q.player-role': 'Quel rôle jouait-il ?',
    'league-pick.q.athlete-country': 'Pour quel pays concourt-il ?',
    'league-pick.q.athlete-sport': 'Dans quel sport concourt-il ?',
    'league-pick.q.edition-city': 'Quelle ville a accueilli ces Jeux ?',
    'league-pick.q.city-year': 'En quelle année {city} a-t-elle accueilli les Jeux ?',
    'league-pick.conf.east': 'Est', 'league-pick.conf.west': 'Ouest',
    'league-pick.div.atlantic': 'Atlantique', 'league-pick.div.central': 'Central', 'league-pick.div.southeast': 'Sud-Est',
    'league-pick.div.northwest': 'Nord-Ouest', 'league-pick.div.pacific': 'Pacifique', 'league-pick.div.southwest': 'Sud-Ouest',
    'league-pick.pos.G': 'Meneur', 'league-pick.pos.F': 'Ailier', 'league-pick.pos.C': 'Pivot',
    'league-pick.role.top': 'Top', 'league-pick.role.jungle': 'Jungle', 'league-pick.role.mid': 'Mid',
    'league-pick.role.bot': 'Bot', 'league-pick.role.support': 'Support',
    'league-pick.sport.athletics': 'Athlétisme', 'league-pick.sport.swimming': 'Natation', 'league-pick.sport.gymnastics': 'Gymnastique',
    'league-pick.sport.cycling': 'Cyclisme', 'league-pick.sport.rowing': 'Aviron', 'league-pick.sport.boxing': 'Boxe',
    'league-pick.sport.fencing': 'Escrime', 'league-pick.sport.wrestling': 'Lutte', 'league-pick.sport.sailing': 'Voile',
    'league-pick.sport.equestrian': 'Équitation', 'league-pick.sport.judo': 'Judo', 'league-pick.sport.tennis': 'Tennis',
    'league-pick.season.summer': 'Jeux d’été', 'league-pick.season.winter': 'Jeux d’hiver',
    'league-pick.round': 'Manche {n} sur {total}', 'league-pick.score': '{pts} pts',
    'league-pick.timer': '{s} s', 'league-pick.timerLabel': 'Temps restant',
    'league-pick.keys': 'Touches 1 à 4, ou touchez une réponse.',
    'league-pick.rule': 'Une bonne réponse rapporte 100 à 200 points : plus c’est rapide, plus ça rapporte.',
    'league-pick.right': 'Bonne réponse !', 'league-pick.wrong': 'Raté : c’était {answer}.',
    'league-pick.timeout': 'Temps écoulé : c’était {answer}.', 'league-pick.result': '{correct} sur {total} bonnes réponses · {pts} points',
  },
  de: {
    'league-pick.q.club-league': 'In welcher Liga spielt dieser Verein?',
    'league-pick.q.player-league': 'In welcher Liga hat er die meisten Saisons gespielt?',
    'league-pick.q.player-nat': 'Aus welchem Land stammt er?',
    'league-pick.q.club-country': 'In welchem Land liegt dieser Verein?',
    'league-pick.q.team-conf': 'In welcher Conference spielt dieses Team?',
    'league-pick.q.team-div': 'In welcher Division spielt dieses Team?',
    'league-pick.q.player-team': 'Für welches Team hat er die meisten Saisons gespielt?',
    'league-pick.q.player-pos': 'Welche Position spielt er?',
    'league-pick.q.team-region': 'Aus welcher Region kommt dieses Team?',
    'league-pick.q.player-role': 'Welche Rolle hat er gespielt?',
    'league-pick.q.athlete-country': 'Für welches Land tritt er an?',
    'league-pick.q.athlete-sport': 'In welcher Sportart tritt er an?',
    'league-pick.q.edition-city': 'Welche Stadt war Gastgeber dieser Spiele?',
    'league-pick.q.city-year': 'In welchem Jahr war {city} Gastgeber der Spiele?',
    'league-pick.conf.east': 'Osten', 'league-pick.conf.west': 'Westen',
    'league-pick.div.atlantic': 'Atlantik', 'league-pick.div.central': 'Central', 'league-pick.div.southeast': 'Südosten',
    'league-pick.div.northwest': 'Nordwesten', 'league-pick.div.pacific': 'Pazifik', 'league-pick.div.southwest': 'Südwesten',
    'league-pick.pos.G': 'Aufbau', 'league-pick.pos.F': 'Flügel', 'league-pick.pos.C': 'Center',
    'league-pick.role.top': 'Top', 'league-pick.role.jungle': 'Jungle', 'league-pick.role.mid': 'Mid',
    'league-pick.role.bot': 'Bot', 'league-pick.role.support': 'Support',
    'league-pick.sport.athletics': 'Leichtathletik', 'league-pick.sport.swimming': 'Schwimmen', 'league-pick.sport.gymnastics': 'Turnen',
    'league-pick.sport.cycling': 'Radsport', 'league-pick.sport.rowing': 'Rudern', 'league-pick.sport.boxing': 'Boxen',
    'league-pick.sport.fencing': 'Fechten', 'league-pick.sport.wrestling': 'Ringen', 'league-pick.sport.sailing': 'Segeln',
    'league-pick.sport.equestrian': 'Reiten', 'league-pick.sport.judo': 'Judo', 'league-pick.sport.tennis': 'Tennis',
    'league-pick.season.summer': 'Sommerspiele', 'league-pick.season.winter': 'Winterspiele',
    'league-pick.round': 'Runde {n} von {total}', 'league-pick.score': '{pts} Pkt.',
    'league-pick.timer': '{s} s', 'league-pick.timerLabel': 'Verbleibende Zeit',
    'league-pick.keys': 'Tasten 1–4 oder tippen.',
    'league-pick.rule': 'Eine richtige Antwort bringt 100 bis 200 Punkte: je schneller, desto mehr.',
    'league-pick.right': 'Richtig!', 'league-pick.wrong': 'Falsch: richtig wäre {answer}.',
    'league-pick.timeout': 'Zeit abgelaufen: richtig wäre {answer}.', 'league-pick.result': '{correct} von {total} richtig · {pts} Punkte',
  },
});

/* ---------- labels and visuals ---------- */

/** Option text in the current language: countries by name, keyed names (conference, role…), or literal text. */
function optionLabel(o) {
  if (o.flag) return countryName(o.flag, getLang());
  if (o.i18n) {
    const key = o.i18n + o.value;
    const s = t(key);
    return s === key ? (o.text ?? o.value) : s;
  }
  return o.text ?? o.value;
}

function optionTile(o) {
  if (o.flag) return el('span', { class: 'lp-flag', 'aria-hidden': 'true' }, flag(o.flag));
  if (o.mono) return teamBadge({ short: o.mono.short, colours: o.mono.colours, name: o.text }, { size: 'md' });
  return el('span', { class: 'lp-short', 'aria-hidden': 'true' }, o.short ?? '?');
}

function initials(name) {
  const words = String(name).replace(/[^\p{L}\s'-]/gu, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const s = words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[words.length - 1][0];
  return s.toUpperCase();
}

function avatar(subject) {
  const [c1, c2] = PALETTE[hashString(subject.id) % PALETTE.length];
  return setVars(el('span', { class: 'monogram monogram--lg', 'aria-hidden': 'true' }, initials(subject.name)), { '--c1': c1, '--c2': c2 });
}

const seasonLabel = (season) => t(`league-pick.season.${season === 'winter' ? 'winter' : 'summer'}`);

function subjectBlock(q) {
  const s = q.subject;
  if (s.kind === 'team') {
    return el('div', { class: 'lp-subject' },
      teamBadge({ short: s.short, colours: s.colours, name: s.name }, { size: 'lg' }),
      el('h2', { class: 'lp-subject__name' }, s.name));
  }
  if (s.kind === 'player') {
    return el('div', { class: 'lp-subject' }, avatar(s), el('h2', { class: 'lp-subject__name' }, s.name));
  }
  if (q.type === 'city-year') {
    return el('div', { class: 'lp-subject' },
      el('span', { class: 'icon-tile', 'data-icon': 'map' }),
      el('h2', { class: 'lp-subject__name' }, s.city),
      el('p', { class: 'lp-subject__sub' }, seasonLabel(s.season)));
  }
  return el('div', { class: 'lp-subject' },
    el('span', { class: 'lp-year' }, String(s.year)),
    el('p', { class: 'lp-subject__sub' }, seasonLabel(s.season)));
}

/* ---------- result ---------- */

function summaryNode(answers, total) {
  const { correct, points } = scoreOf(answers);
  return el('div', { class: 'lp-summary' },
    el('p', { class: 'lp-summary__line' }, t('league-pick.result', { correct, total, pts: points })),
    el('p', { class: 'lp-squares', 'aria-hidden': 'true' }, shareSquares(answers)));
}

function resultFor(answers, total, { sportName, puzzleNo }) {
  const { correct, points } = scoreOf(answers);
  return {
    won: isWon(correct),
    score: correct,
    numeric: points,
    higherIsBetter: true,
    summary: summaryNode(answers, total),
    shareText: shareText({ sport: sportName, puzzleNo, answers }),
  };
}

/* ---------- game ---------- */

bootGame({
  id: GAME,
  async render(ctx) {
    const data = await loadSport(ctx.sport);
    const rounds = buildRounds(data, ctx.rng, { sport: ctx.sport, mode: ctx.mode, count: ROUNDS });
    if (!rounds.length) throw new Error(`${GAME}: not enough ${ctx.sport} data`);
    const total = rounds.length;
    const daily = ctx.mode === 'daily';
    const sportName = sportById(ctx.sport)?.name.en ?? ctx.sport;
    const finishInfo = { sportName, puzzleNo: ctx.puzzleNo };

    // Restore a daily run: the rounds are the same for everyone today, so saved answers line up.
    const saved = daily ? loadProgress(GAME, ctx.sport, ctx.dateKey) : null;
    const valid = saved && Array.isArray(saved.answers) && saved.answers.length <= total
      && saved.answers.every((a, i) => a.value === null || rounds[i].options.some((o) => o.value === a.value));
    const answers = valid ? saved.answers.map((a) => ({ value: a.value, ok: !!a.ok, left: Number(a.left) || 0 })) : [];

    if (valid && saved.done) {
      ctx.root.replaceChildren(summaryNode(answers, total));
      ctx.showFinished(resultFor(answers, total, finishInfo));
      return null;
    }

    const roundEl = el('span', { class: 'counter' });
    const scoreEl = el('span', { class: 'counter' });
    const timeEl = el('span', { class: 'counter lp-time' });
    const bar = el('span', { class: 'lp-timer__bar' });
    const timer = el('div', { class: 'lp-timer', role: 'img', 'aria-label': t('league-pick.timerLabel') }, bar);
    const prompt = el('section', { class: 'panel lp-prompt' });
    const grid = el('div', { class: 'lp-grid' });
    const feedback = el('p', { class: 'lp-feedback' });

    ctx.root.replaceChildren(
      el('div', { class: 'lp' },
        el('div', { class: 'lp-meta' }, roundEl, timeEl, scoreEl),
        timer,
        prompt,
        grid,
        feedback,
        el('p', { class: 'hint' }, t('league-pick.keys'), ' ', t('league-pick.rule'))));

    let index = answers.length;
    let locked = false;
    let remaining = TIME_LIMIT_MS;
    let last = 0;
    let tickId = null;
    let nextId = null;
    let heldNext = false; // the panel opened between two rounds: the next one waits
    let pause = null;
    let finished = false;

    const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    function paintTimer() {
      setVars(bar, { '--p': String(Math.max(0, remaining) / TIME_LIMIT_MS) });
      timer.classList.toggle('lp-timer--warn', remaining < WARN_MS);
      timeEl.textContent = t('league-pick.timer', { s: Math.ceil(Math.max(0, remaining) / 1000) });
    }

    function tick() {
      const now = performance.now();
      remaining = Math.max(0, remaining - (now - last));
      last = now;
      paintTimer();
      if (remaining <= 0) settle(null, false, 0);
    }

    function startRound() {
      const q = rounds[index];
      locked = false;
      remaining = TIME_LIMIT_MS;
      roundEl.textContent = t('league-pick.round', { n: index + 1, total });
      scoreEl.textContent = t('league-pick.score', { pts: scoreOf(answers).points });
      prompt.replaceChildren(subjectBlock(q), el('h3', { class: 'lp-question' }, t(q.prompt, q.vars)));
      grid.replaceChildren(...q.options.map((o, i) => optionCard(o, i)));
      feedback.textContent = '';
      paintIcons(prompt);
      paintTimer();
      runClock();
    }

    function runClock() {
      clearInterval(tickId);
      last = performance.now();
      if (!pause.active()) tickId = setInterval(tick, TICK_MS);
    }

    function onPause() {
      if (!locked && !finished) tick(); // the time up to now counts, and may end the round
      clearInterval(tickId);
      if (nextId !== null) {
        clearTimeout(nextId);
        nextId = null;
        heldNext = true;
      }
    }

    function onResume() {
      if (heldNext) {
        heldNext = false;
        nextId = setTimeout(advance, NEXT_MS);
      } else if (!locked && !finished) runClock();
    }

    function optionCard(o, i) {
      const mark = el('span', { class: 'lp-option__mark', 'aria-hidden': 'true' });
      const card = el('button', { class: 'card lp-option', type: 'button', 'data-value': o.value },
        el('span', { class: 'lp-option__tile' }, optionTile(o)),
        el('span', { class: 'lp-option__name' }, optionLabel(o)),
        el('span', { class: 'lp-option__key', 'aria-hidden': 'true' }, String(i + 1)),
        mark);
      if (o.accent) setVars(card, { '--accent': o.accent });
      card.addEventListener('click', () => choose(i));
      return card;
    }

    function choose(i) {
      if (locked || finished) return;
      const q = rounds[index];
      const o = q.options[i];
      settle(o.value, o.value === q.answer, remaining);
    }

    function settle(value, ok, left) {
      if (locked) return;
      locked = true;
      clearInterval(tickId);
      const q = rounds[index];
      answers.push({ value, ok, left });
      const correctValue = q.answer;
      let correctLabel = '';
      [...grid.children].forEach((card, i) => {
        const o = q.options[i];
        card.setAttribute('aria-disabled', 'true');
        if (o.value === correctValue) { correctLabel = optionLabel(o); markCard(card, 'ok', 'check'); }
        else if (o.value === value) markCard(card, 'bad', 'x');
        else card.classList.add('lp-option--dim');
      });
      feedback.textContent = ok ? t('league-pick.right')
        : value === null ? t('league-pick.timeout', { answer: correctLabel })
          : t('league-pick.wrong', { answer: correctLabel });
      scoreEl.textContent = t('league-pick.score', { pts: scoreOf(answers).points });
      if (daily) saveProgress(GAME, ctx.sport, ctx.dateKey, { answers, done: false });
      if (reduced()) advance();
      else nextId = setTimeout(advance, NEXT_MS);
    }

    function markCard(card, state, icon) {
      card.classList.add(`cell--${state}`);
      card.querySelector('.lp-option__mark').setAttribute('data-icon', icon);
      paintIcons(card); // paints descendants only, so pass the card, not the icon
    }

    function advance() {
      nextId = null;
      index++;
      if (index >= total) return end();
      startRound();
    }

    function end() {
      finished = true;
      clearInterval(tickId);
      const result = resultFor(answers, total, finishInfo);
      if (daily) saveProgress(GAME, ctx.sport, ctx.dateKey, { answers, done: true });
      prompt.replaceChildren(el('h3', { class: 'lp-question' }, t('league-pick.result', { correct: result.score, total, pts: result.numeric })));
      grid.replaceChildren();
      feedback.textContent = '';
      ctx.finish(result);
    }

    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= 4 && grid.children[n - 1]) {
        e.preventDefault();
        choose(n - 1);
      }
    };
    window.addEventListener('keydown', onKey);

    if (index >= total) { end(); return null; }
    pause = pauseWithPanel({ root: ctx.root, onPause, onResume });
    startRound();

    return () => {
      pause.stop();
      window.removeEventListener('keydown', onKey);
      clearInterval(tickId);
      clearTimeout(nextId);
    };
  },
});
