/* Logic grid page: weekly daily puzzle (same for everyone in the week) or random practice puzzle.
   Puzzles are generated at build time (scripts/puzzles/logic-grid.js) into puzzles/logic-grid/<sport>.json. */

import { bootGame } from '../../ui/shell.js';
import { el } from '../../ui/dom.js';
import { addStrings, t, tx } from '../../engine/i18n.js';
import { loadSport } from '../../engine/data.js';
import { mulberry32, hashString, pick, shuffle } from '../../engine/seed.js';
import { loadProgress, saveProgress } from '../../engine/storage.js';
import { SPORTS } from '../../registry.js';
import { createBoard } from './view.js';
import {
  MAX_CHECKS, createState, placeTile, moveTile, returnTile, check, applyHint, reveal, isSolved, markWon,
  rankedSeconds, fmtTime, shareText,
} from './logic.js';

addStrings({
  en: {
    'logic-grid.check': 'Check', 'logic-grid.hint': 'Hint', 'logic-grid.giveUp': 'Give up',
    'logic-grid.placed': '{n} of {total} placed', 'logic-grid.trayTitle': 'Tiles to place ({n})',
    'logic-grid.tray': 'Tiles', 'logic-grid.board': 'Grid',
    'logic-grid.help': 'Tap a tile, then a cell (or drag it). Tap a placed tile to send it back. Every tile is a clue about the other teams.',
    'logic-grid.emptyCell': 'Empty', 'logic-grid.cellEmpty': '{cell}, empty', 'logic-grid.cellLabel': '{cell}: {team}',
    'logic-grid.noClue': 'No clue for this team: work it out from the others.',
    'logic-grid.selected': '{team} selected. Now tap a cell.', 'logic-grid.pickFirst': 'Tap a tile first, then a cell.',
    'logic-grid.locked': 'This tile was placed by a hint and is locked.',
    'logic-grid.checkResult': '{n} of {total} tiles are in the right place.', 'logic-grid.noChecks': 'No checks left.',
    'logic-grid.hintResult': 'Hint: a tile is now locked in its place (+1 minute).', 'logic-grid.noHint': 'Nothing left to hint.',
    'logic-grid.solved': 'Grid complete!', 'logic-grid.revealed': 'Solution revealed',
    'logic-grid.summary': 'Time {time} · Checks {checks} · Hints {hints}', 'logic-grid.penalty': 'Each hint adds one minute to your time.',
    'logic-grid.noPuzzles': 'No logic grid is available for this sport yet.',
    'logic-grid.checksLeft': '{n} left',
  },
  fr: {
    'logic-grid.check': 'Vérifier', 'logic-grid.hint': 'Indice', 'logic-grid.giveUp': 'Abandonner',
    'logic-grid.placed': '{n} sur {total} placées', 'logic-grid.trayTitle': 'Cases à placer ({n})',
    'logic-grid.tray': 'Cases', 'logic-grid.board': 'Grille',
    'logic-grid.help': 'Touchez une case, puis une cellule (ou faites-la glisser). Touchez une case placée pour la renvoyer. Chaque case est un indice sur les autres équipes.',
    'logic-grid.emptyCell': 'Vide', 'logic-grid.cellEmpty': '{cell}, vide', 'logic-grid.cellLabel': '{cell} : {team}',
    'logic-grid.noClue': 'Pas d’indice pour cette équipe : déduisez-la des autres.',
    'logic-grid.selected': '{team} sélectionnée. Touchez maintenant une cellule.', 'logic-grid.pickFirst': 'Touchez d’abord une case, puis une cellule.',
    'logic-grid.locked': 'Cette case a été placée par un indice et est verrouillée.',
    'logic-grid.checkResult': '{n} cases sur {total} sont bien placées.', 'logic-grid.noChecks': 'Plus de vérifications.',
    'logic-grid.hintResult': 'Indice : une case est verrouillée à sa place (+1 minute).', 'logic-grid.noHint': 'Plus rien à indiquer.',
    'logic-grid.solved': 'Grille complète !', 'logic-grid.revealed': 'Solution révélée',
    'logic-grid.summary': 'Temps {time} · Vérifications {checks} · Indices {hints}', 'logic-grid.penalty': 'Chaque indice ajoute une minute à votre temps.',
    'logic-grid.noPuzzles': 'Aucune grille logique n’est disponible pour ce sport pour l’instant.',
    'logic-grid.checksLeft': 'encore {n}',
  },
  de: {
    'logic-grid.check': 'Prüfen', 'logic-grid.hint': 'Tipp', 'logic-grid.giveUp': 'Aufgeben',
    'logic-grid.placed': '{n} von {total} platziert', 'logic-grid.trayTitle': 'Noch zu platzieren ({n})',
    'logic-grid.tray': 'Felder', 'logic-grid.board': 'Gitter',
    'logic-grid.help': 'Tippe ein Feld, dann eine Zelle (oder ziehe es hin). Tippe ein platziertes Feld an, um es zurückzulegen. Jedes Feld ist ein Hinweis auf die anderen Teams.',
    'logic-grid.emptyCell': 'Leer', 'logic-grid.cellEmpty': '{cell}, leer', 'logic-grid.cellLabel': '{cell}: {team}',
    'logic-grid.noClue': 'Kein Hinweis zu diesem Team: leite es aus den anderen ab.',
    'logic-grid.selected': '{team} gewählt. Tippe jetzt eine Zelle an.', 'logic-grid.pickFirst': 'Tippe zuerst ein Feld, dann eine Zelle an.',
    'logic-grid.locked': 'Dieses Feld wurde durch einen Tipp platziert und ist gesperrt.',
    'logic-grid.checkResult': '{n} von {total} Feldern stehen richtig.', 'logic-grid.noChecks': 'Keine Prüfungen mehr.',
    'logic-grid.hintResult': 'Tipp: ein Feld ist jetzt gesperrt an seinem Platz (+1 Minute).', 'logic-grid.noHint': 'Nichts mehr zu tippen.',
    'logic-grid.solved': 'Gitter vollständig!', 'logic-grid.revealed': 'Lösung aufgedeckt',
    'logic-grid.summary': 'Zeit {time} · Prüfungen {checks} · Tipps {hints}', 'logic-grid.penalty': 'Jeder Tipp fügt deiner Zeit eine Minute hinzu.',
    'logic-grid.noPuzzles': 'Für diesen Sport gibt es noch kein Logikgitter.',
    'logic-grid.checksLeft': 'noch {n}',
  },
});

async function loadPuzzles(sport, fixtures) {
  const url = new URL(`../../../puzzles/logic-grid/${fixtures ? 'fixtures/' : ''}${sport}.json`, import.meta.url);
  const res = await fetch(url);
  if (!res.ok) return [];
  return res.json();
}

/** Team id → display record (teams.json, or Olympic editions shown as "City year"). */
function tileInfoOf(data) {
  return (id) => {
    const team = data.teamById.get(id);
    if (team) return team;
    const ed = data.extra.editions?.get(id);
    if (ed) return { name: `${ed.city} ${ed.year}`, short: ed.city.slice(0, 3).toUpperCase(), colours: null };
    return { name: id, short: '?', colours: null };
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
    // weekly daily puzzle: seeded by the week key so everyone gets the same grid; practice uses the page seed
    const rng = daily ? mulberry32(hashString(`${ctx.dateKey}:logic-grid:${ctx.sport}`)) : ctx.rng;
    const puzzle = pick(rng, puzzles);
    const N = puzzle.cells.length;
    const info = tileInfoOf(data);
    const clue = (id) => (puzzle.clues[id] ? tx(puzzle.clues[id]) : null);
    const sportName = tx(SPORTS.find((s) => s.id === ctx.sport)?.name) || ctx.sport;

    const saved = daily ? loadProgress('logic-grid', ctx.sport, ctx.dateKey) : null;
    let state = saved && saved.puzzleId === puzzle.id ? saved : createState(puzzle, shuffle(rng, puzzle.cells));
    let finished = state.status !== 'playing';
    let last = Date.now();
    let persistTicks = 0;

    const persist = () => { if (daily) saveProgress('logic-grid', ctx.sport, ctx.dateKey, state); };
    const counts = () => ({ placed: state.cells.filter(Boolean).length });

    const makeResult = (won) => {
      const seconds = rankedSeconds(state);
      const summary = el('div', { class: 'lg-summary' },
        el('p', { class: 'sheet__body' }, t('logic-grid.summary', { time: fmtTime(state.elapsed / 1000), checks: state.checks, hints: state.hints })),
        state.hints ? el('p', { class: 'hint' }, t('logic-grid.penalty')) : null);
      return {
        won,
        score: state.checks,
        numeric: won ? seconds : undefined,
        higherIsBetter: false,
        title: t(won ? 'logic-grid.solved' : 'logic-grid.revealed'),
        summary,
        shareText: won ? shareText({ sportName, weekKey: ctx.dateKey, seconds, checks: state.checks, hints: state.hints }) : undefined,
      };
    };

    let view = null;
    const refresh = (msg) => {
      view.update(state, { finished, revealed: state.status === 'gaveup', ...counts(), checksLeft: MAX_CHECKS - state.checks });
      if (msg !== undefined) view.announce(msg);
    };
    const paintTimer = () => view.setTimer(fmtTime(state.elapsed / 1000));

    const finish = (won) => {
      finished = true;
      state = won ? markWon(state) : reveal(state, puzzle);
      persist();
      refresh('');
      ctx.finish(makeResult(won));
    };

    const afterChange = (next) => {
      if (next === state) return;
      state = next;
      persist();
      refresh('');
      if (isSolved(state, puzzle)) finish(true);
    };

    view = createBoard({
      root: ctx.root,
      puzzle,
      info,
      clue,
      handlers: {
        place: (id, cell) => afterChange(placeTile(state, id, cell)),
        move: (from, to) => afterChange(moveTile(state, from, to)),
        returnTile: (cell) => afterChange(returnTile(state, cell)),
        check: () => {
          if (finished || state.checks >= MAX_CHECKS) return;
          const { state: next, correct } = check(state, puzzle);
          state = next;
          persist();
          refresh(t('logic-grid.checkResult', { n: correct, total: N }));
        },
        hint: () => {
          if (finished) return;
          const next = applyHint(state, puzzle);
          if (!next) { view.announce(t('logic-grid.noHint')); return; }
          state = next;
          persist();
          refresh(t('logic-grid.hintResult'));
          if (isSolved(state, puzzle)) finish(true);
        },
        giveUp: () => { if (!finished) finish(false); },
      },
    });

    refresh('');
    paintTimer();
    if (finished) {
      ctx.showFinished(makeResult(state.status === 'won'));
    }

    // timer: counts from the first placement; saved every ~10 s
    const timerId = setInterval(() => {
      const now = Date.now();
      if (!finished && state.started) {
        state = { ...state, elapsed: state.elapsed + (now - last) };
        paintTimer();
        if (++persistTicks % 10 === 0) persist();
      }
      last = now;
    }, 1000);

    return () => {
      clearInterval(timerId);
      view.destroy();
    };
  },
});
