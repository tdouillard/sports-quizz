/* Logic grid page: daily puzzle (same for everyone on the day) or random practice puzzle.
   Puzzles are generated at build time (scripts/puzzles/logic-grid.js) into puzzles/logic-grid/<sport>.json.
   One cell is open at the start; guess the others, the hints in the cells and the hint list help. */

import { bootGame } from '../../ui/shell.js';
import { el } from '../../ui/dom.js';
import { addStrings, t, tx } from '../../engine/i18n.js';
import { loadSport } from '../../engine/data.js';
import { mulberry32, hashString, pick } from '../../engine/seed.js';
import { loadProgress, saveProgress } from '../../engine/storage.js';
import { SPORTS } from '../../registry.js';
import { cellName } from './clues.js';
import { createBoard } from './view.js';
import {
  createState, restoreState, guess, revealCell, giveUp, markWon, isSolved,
  rankedSeconds, fmtTime, shareText, tickDelta,
} from './logic.js';
import { pauseWithPanel } from '../../ui/panel-pause.js';

addStrings({
  en: {
    'logic-grid.guess': 'Guess', 'logic-grid.hintBtn': 'Hint', 'logic-grid.hintAria': '{cell}: show {n} hint(s)',
    'logic-grid.cellLocked': '{cell}, not found yet. Tap to guess its team.',
    'logic-grid.board': 'Grid', 'logic-grid.found': '{n} of {total} found', 'logic-grid.mistakes': 'Mistakes: {n}',
    'logic-grid.reveal': 'Reveal (+1 min)', 'logic-grid.giveUp': 'Give up',
    'logic-grid.hintsTitle': 'Hints ({n})', 'logic-grid.hintsEmpty': 'Hints appear as you find teams.',
    'logic-grid.usedHints': 'Used hints ({n})',
    'logic-grid.teams': 'Teams', 'logic-grid.teamsTitle': 'The teams of this grid', 'logic-grid.teamsClose': 'Close',
    'logic-grid.teamsHelp': 'Grouped as the hints use them: conference and division, league, or region. Found teams show their cell.', 'logic-grid.teamFound': 'found in {cell}',
    'logic-grid.done': 'Used', 'logic-grid.doneTitle': 'Every cell it mentions is found.',
    'logic-grid.hintFrom': 'Hint from {cell}: {text}',
    'logic-grid.pickerTitle': 'Which team is in {cell}?', 'logic-grid.pickerHelp': 'Search or tap a team. A wrong guess counts as a mistake.',
    'logic-grid.searchTeam': 'Team name', 'logic-grid.remaining': 'Teams not found yet', 'logic-grid.cancel': 'Cancel',
    'logic-grid.correct': 'Correct: {team} is in {cell}.', 'logic-grid.correctHint': 'Correct: {team} is in {cell}. Its hint is in the list.',
    'logic-grid.wrong': 'Wrong: {team} is not in {cell}. Mistakes: {n}.',
    'logic-grid.helpUsed': 'Revealed {cell}: {team}. +1 minute.', 'logic-grid.noHelp': 'Nothing left to reveal.',
    'logic-grid.help': 'Tap a locked cell and name its team. Found cells carry hints about other cells: a hint is used up once every cell it mentions is found.',
    'logic-grid.solved': 'Grid complete!', 'logic-grid.revealed': 'Solution revealed',
    'logic-grid.summary': 'Time {time} · Mistakes {mistakes} · Help {helps}', 'logic-grid.penalty': 'Each help adds one minute to your time.',
    'logic-grid.noPuzzles': 'No logic grid is available for this sport yet.',
  },
  fr: {
    'logic-grid.guess': 'Deviner', 'logic-grid.hintBtn': 'Indice', 'logic-grid.hintAria': '{cell} : afficher {n} indice(s)',
    'logic-grid.cellLocked': '{cell}, pas encore trouvée. Touchez pour deviner l’équipe.',
    'logic-grid.board': 'Grille', 'logic-grid.found': '{n} sur {total} trouvées', 'logic-grid.mistakes': 'Erreurs : {n}',
    'logic-grid.reveal': 'Révéler (+1 min)', 'logic-grid.giveUp': 'Abandonner',
    'logic-grid.hintsTitle': 'Indices ({n})', 'logic-grid.hintsEmpty': 'Les indices apparaissent au fil des équipes trouvées.',
    'logic-grid.usedHints': 'Indices utilisés ({n})',
    'logic-grid.teams': 'Équipes', 'logic-grid.teamsTitle': 'Les équipes de cette grille', 'logic-grid.teamsClose': 'Fermer',
    'logic-grid.teamsHelp': 'Classées comme dans les indices : conférence et division, ligue ou région. Les équipes trouvées indiquent leur case.', 'logic-grid.teamFound': 'trouvée en {cell}',
    'logic-grid.done': 'Utilisé', 'logic-grid.doneTitle': 'Toutes les cases mentionnées sont trouvées.',
    'logic-grid.hintFrom': 'Indice de {cell} : {text}',
    'logic-grid.pickerTitle': 'Quelle équipe est en {cell} ?', 'logic-grid.pickerHelp': 'Cherchez ou touchez une équipe. Une erreur compte comme faute.',
    'logic-grid.searchTeam': 'Nom de l’équipe', 'logic-grid.remaining': 'Équipes non trouvées', 'logic-grid.cancel': 'Annuler',
    'logic-grid.correct': 'Bonne réponse : {team} est en {cell}.', 'logic-grid.correctHint': 'Bonne réponse : {team} est en {cell}. Son indice est dans la liste.',
    'logic-grid.wrong': 'Faux : {team} n’est pas en {cell}. Erreurs : {n}.',
    'logic-grid.helpUsed': 'Case {cell} révélée : {team}. +1 minute.', 'logic-grid.noHelp': 'Plus rien à révéler.',
    'logic-grid.help': 'Touchez une case verrouillée et donnez son équipe. Les cases trouvées portent des indices sur d’autres cases : un indice est utilisé dès que toutes les cases qu’il cite sont trouvées.',
    'logic-grid.solved': 'Grille complète !', 'logic-grid.revealed': 'Solution révélée',
    'logic-grid.summary': 'Temps {time} · Erreurs {mistakes} · Aide {helps}', 'logic-grid.penalty': 'Chaque aide ajoute une minute à votre temps.',
    'logic-grid.noPuzzles': 'Aucune grille logique n’est disponible pour ce sport pour l’instant.',
  },
  de: {
    'logic-grid.guess': 'Raten', 'logic-grid.hintBtn': 'Tipp', 'logic-grid.hintAria': '{cell}: {n} Tipp(s) anzeigen',
    'logic-grid.cellLocked': '{cell}, noch nicht gefunden. Tippe, um das Team zu raten.',
    'logic-grid.board': 'Gitter', 'logic-grid.found': '{n} von {total} gefunden', 'logic-grid.mistakes': 'Fehler: {n}',
    'logic-grid.reveal': 'Aufdecken (+1 Min.)', 'logic-grid.giveUp': 'Aufgeben',
    'logic-grid.hintsTitle': 'Tipps ({n})', 'logic-grid.hintsEmpty': 'Tipps erscheinen, sobald du Teams findest.',
    'logic-grid.usedHints': 'Benutzte Tipps ({n})',
    'logic-grid.teams': 'Teams', 'logic-grid.teamsTitle': 'Die Teams dieses Gitters', 'logic-grid.teamsClose': 'Schließen',
    'logic-grid.teamsHelp': 'Gruppiert wie in den Tipps: Conference und Division, Liga oder Region. Gefundene Teams zeigen ihr Feld.', 'logic-grid.teamFound': 'gefunden auf {cell}',
    'logic-grid.done': 'Erledigt', 'logic-grid.doneTitle': 'Alle genannten Felder sind gefunden.',
    'logic-grid.hintFrom': 'Tipp von {cell}: {text}',
    'logic-grid.pickerTitle': 'Welches Team steht auf {cell}?', 'logic-grid.pickerHelp': 'Suche oder tippe ein Team an. Ein falscher Tipp zählt als Fehler.',
    'logic-grid.searchTeam': 'Teamname', 'logic-grid.remaining': 'Noch nicht gefundene Teams', 'logic-grid.cancel': 'Abbrechen',
    'logic-grid.correct': 'Richtig: {team} steht auf {cell}.', 'logic-grid.correctHint': 'Richtig: {team} steht auf {cell}. Sein Tipp steht in der Liste.',
    'logic-grid.wrong': 'Falsch: {team} steht nicht auf {cell}. Fehler: {n}.',
    'logic-grid.helpUsed': 'Feld {cell} aufgedeckt: {team}. +1 Minute.', 'logic-grid.noHelp': 'Nichts mehr aufzudecken.',
    'logic-grid.help': 'Tippe ein gesperrtes Feld an und nenne sein Team. Gefundene Felder tragen Tipps über andere Felder: ein Tipp ist erledigt, sobald alle genannten Felder gefunden sind.',
    'logic-grid.solved': 'Gitter vollständig!', 'logic-grid.revealed': 'Lösung aufgedeckt',
    'logic-grid.summary': 'Zeit {time} · Fehler {mistakes} · Hilfe {helps}', 'logic-grid.penalty': 'Jede Hilfe fügt deiner Zeit eine Minute hinzu.',
    'logic-grid.noPuzzles': 'Für diesen Sport gibt es noch kein Logikgitter.',
  },
});

async function loadPuzzles(sport, fixtures) {
  const url = new URL(`../../../puzzles/logic-grid/${fixtures ? 'fixtures/' : ''}${sport}.json`, import.meta.url);
  const res = await fetch(url);
  if (!res.ok) return [];
  return res.json();
}

/** Team id → display record: name, nick (the name clues use), short monogram, colours, and the names to search. */
function infoOf(data, nicks) {
  // nick = the name the puzzle uses (stored with the puzzle, so tiles and clue texts always agree)
  const withNames = (rec) => ({ ...rec, names: [...new Set([rec.nick, rec.name, ...rec.aliases])] });
  return (id) => {
    const team = data.teamById.get(id);
    if (team) {
      return withNames({
        name: team.name, nick: nicks?.[id] ?? team.aliases?.[0] ?? team.name, short: team.short, colours: team.colours, aliases: team.aliases ?? [],
        city: team.city ?? null, country: team.country ?? null, group: team.group ?? null, division: team.division ?? null, league: team.league ?? null,
      });
    }
    const ed = data.extra.editions?.get(id);
    if (ed) {
      const name = `${ed.city} ${ed.year}`;
      return withNames({
        name, nick: nicks?.[id] ?? name, short: ed.city.slice(0, 3).toUpperCase(), colours: null, aliases: [],
        city: ed.city, country: ed.country ?? null, season: ed.season ?? null,
      });
    }
    return withNames({ name: id, nick: nicks?.[id] ?? id, short: '?', colours: null, aliases: [] });
  };
}

bootGame({
  id: 'logic-grid',
  async render(ctx) {
    const fixtures = new URLSearchParams(location.search).get('data') === 'fixtures';
    const [data, puzzles] = await Promise.all([loadSport(ctx.sport), loadPuzzles(ctx.sport, fixtures)]);
    if (!puzzles.length) {
      ctx.root.append(el('div', { class: 'notice' }, el('span', { 'data-icon': 'alert' }), el('span', { class: 'notice__text' }, t('logic-grid.noPuzzles'))));
      return;
    }
    const daily = ctx.mode === 'daily';
    // daily puzzle: seeded by the date key so everyone gets the same grid; practice uses the page seed
    const rng = daily ? mulberry32(hashString(`${ctx.dateKey}:logic-grid:${ctx.sport}`)) : ctx.rng;
    const puzzle = pick(rng, puzzles);
    const info = infoOf(data, puzzle.nicks);
    const sportName = tx(SPORTS.find((s) => s.id === ctx.sport)?.name) || ctx.sport;

    const saved = daily ? loadProgress('logic-grid', ctx.sport, ctx.dateKey) : null;
    let state = restoreState(saved, puzzle) ?? createState(puzzle);
    let finished = state.status !== 'playing';
    let last = Date.now();
    let persistTicks = 0;

    const persist = () => { if (daily) saveProgress('logic-grid', ctx.sport, ctx.dateKey, state); };

    const makeResult = (won) => {
      const seconds = rankedSeconds(state);
      const summary = el('div', { class: 'lg-summary' },
        el('p', { class: 'sheet__body' }, t('logic-grid.summary', { time: fmtTime(state.elapsed / 1000), mistakes: state.mistakes, helps: state.helps })),
        state.helps ? el('p', { class: 'hint' }, t('logic-grid.penalty')) : null);
      return {
        won,
        score: state.mistakes,
        numeric: won ? seconds : undefined,
        higherIsBetter: false,
        title: t(won ? 'logic-grid.solved' : 'logic-grid.revealed'),
        summary,
        shareText: won ? shareText({ sportName, dateKey: ctx.dateKey, seconds, mistakes: state.mistakes, helps: state.helps }) : undefined,
      };
    };

    let view = null;
    const refresh = (msg) => {
      view.update(state, { finished });
      if (msg !== undefined) view.announce(msg);
    };
    const paintTimer = () => view.setTimer(fmtTime(state.elapsed / 1000));

    const finish = (won) => {
      finished = true;
      state = won ? markWon(state) : giveUp(state);
      persist();
      refresh(t(won ? 'logic-grid.solved' : 'logic-grid.revealed'));
      ctx.finish(makeResult(won));
    };

    const applied = (next, msg) => {
      state = next;
      persist();
      refresh(msg);
      if (isSolved(state)) finish(true);
    };

    view = createBoard({
      root: ctx.root,
      puzzle,
      info,
      handlers: {
        guess: (cell, team) => {
          if (finished) return;
          const { state: next, correct } = guess(state, puzzle, cell, team);
          if (next === state) return;
          const label = cellName(cell, puzzle.cols);
          const name = info(team).nick;
          const msg = correct
            ? t(puzzle.clues[team] ? 'logic-grid.correctHint' : 'logic-grid.correct', { team: name, cell: label })
            : t('logic-grid.wrong', { team: name, cell: label, n: next.mistakes });
          applied(next, msg);
        },
        help: () => {
          if (finished) return;
          const next = revealCell(state);
          if (!next) { view.announce(t('logic-grid.noHelp')); return; }
          const cell = next.order[next.order.length - 1];
          applied(next, t('logic-grid.helpUsed', { cell: cellName(cell, puzzle.cols), team: info(puzzle.cells[cell]).nick }));
        },
        giveUp: () => { if (!finished) finish(false); },
      },
    });

    refresh('');
    paintTimer();
    if (finished) ctx.showFinished(makeResult(state.status === 'won'));

    // timer: counts from the first guess, only while the page is visible (a phone asleep adds nothing) and the "What's new"
    // panel is closed; saved every ~10 s
    const pause = pauseWithPanel({ root: ctx.root, onPause: () => onRunning(), onResume: () => onRunning() });
    const running = () => document.visibilityState !== 'hidden' && !pause.active();
    let counting = running();
    const accrue = (now, visible) => {
      state = { ...state, elapsed: state.elapsed + tickDelta({ now, last, visible }) };
    };
    const timerId = setInterval(() => {
      const now = Date.now();
      if (!finished && state.started) {
        accrue(now, counting);
        paintTimer();
        if (++persistTicks % 10 === 0) persist();
      }
      last = now;
    }, 1000);
    // stops: count the time up to now, save; runs again: the clock restarts from now
    const onRunning = () => {
      if (running() === counting) return;
      const now = Date.now();
      if (counting && !finished && state.started) {
        accrue(now, true);
        paintTimer();
        persist();
      }
      counting = !counting;
      last = now;
    };
    document.addEventListener('visibilitychange', onRunning);

    return () => {
      pause.stop();
      clearInterval(timerId);
      document.removeEventListener('visibilitychange', onRunning);
      view.destroy();
    };
  },
});
