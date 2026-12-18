/* Career map: a hidden player's career drawn on a map (stars = clubs in career order, or host cities for the Olympics;
   arrows = the moves). Six guesses; each wrong guess unlocks the next hint. Pure rules are in logic.js, geometry in
   projection.js, the country outlines are pre-drawn in maps/<region>.json (scripts/maps/build.js). */

import { bootGame } from '../../ui/shell.js';
import { el, setVars } from '../../ui/dom.js';
import { createSearch } from '../../ui/search.js';
import { teamBadge, flag, countryName } from '../../ui/badge.js';
import { paintIcons } from '../../icons.js';
import { t, tx, addStrings, getLang } from '../../engine/i18n.js';
import { loadSport } from '../../engine/data.js';
import { loadProgress, saveProgress } from '../../engine/storage.js';
import { sportById } from '../../registry.js';
import { projectPoint } from './projection.js';
import * as L from './logic.js';

const GAME = 'career-map';
const NS = 'http://www.w3.org/2000/svg';
const STAR = 30; // star radius in viewBox units (maps are 1000 units wide: ~9 px on a 390 px phone)
const BADGE = 23; // number badge radius
const YEAR_SIZE = 28; // year label font size (units); labels that would collide with an earlier one are left out

addStrings({
  en: {
    'career-map.legend': 'Stars: clubs in career order (Olympics: host cities). Arrows go to the next stop; dashed arrows are loans.',
    'career-map.mapLabel': 'Career map: the stops of the hidden player, in order',
    'career-map.hints': 'Hints',
    'career-map.hintsCount': '{n} of 5 hints unlocked',
    'career-map.hintsDone': 'All hints are shown.',
    'career-map.h.years': 'Seasons',
    'career-map.h.clubs': 'Clubs',
    'career-map.h.hosts': 'Host cities',
    'career-map.h.nationality': 'Nationality',
    'career-map.h.position': 'Position',
    'career-map.h.initials': 'Initials',
    'career-map.path': 'Career path',
    'career-map.hit': 'Correct',
    'career-map.miss': 'Wrong',
    'career-map.hitMsg': 'Yes, that is the player.',
    'career-map.newHint': 'New hint: {hint}.',
    'career-map.placeholder': 'Name the player…',
    'career-map.none': 'No career path in this data yet.',
    'career-map.loan': 'loan',
  },
  fr: {
    'career-map.legend': 'Étoiles : clubs dans l’ordre de carrière (JO : villes hôtes). Les flèches vont à l’étape suivante ; flèches pointillées = prêts.',
    'career-map.mapLabel': 'Carte de carrière : les étapes du joueur mystère, dans l’ordre',
    'career-map.hints': 'Indices',
    'career-map.hintsCount': '{n} indices sur 5 révélés',
    'career-map.hintsDone': 'Tous les indices sont affichés.',
    'career-map.h.years': 'Saisons',
    'career-map.h.clubs': 'Clubs',
    'career-map.h.hosts': 'Villes hôtes',
    'career-map.h.nationality': 'Nationalité',
    'career-map.h.position': 'Poste',
    'career-map.h.initials': 'Initiales',
    'career-map.path': 'Parcours',
    'career-map.hit': 'Bon joueur',
    'career-map.miss': 'Raté',
    'career-map.hitMsg': 'Oui, c’est le joueur.',
    'career-map.newHint': 'Nouvel indice : {hint}.',
    'career-map.placeholder': 'Nommez le joueur…',
    'career-map.none': 'Pas de parcours dans ces données.',
    'career-map.loan': 'prêt',
  },
  de: {
    'career-map.legend': 'Sterne: Vereine in Karrierereihenfolge (Olympia: Gastgeberstädte). Pfeile zeigen zur nächsten Station; gestrichelt = Leihe.',
    'career-map.mapLabel': 'Karriere-Karte: die Stationen des gesuchten Spielers in Reihenfolge',
    'career-map.hints': 'Hinweise',
    'career-map.hintsCount': '{n} von 5 Hinweisen offen',
    'career-map.hintsDone': 'Alle Hinweise sind offen.',
    'career-map.h.years': 'Saisons',
    'career-map.h.clubs': 'Vereine',
    'career-map.h.hosts': 'Gastgeberstädte',
    'career-map.h.nationality': 'Nationalität',
    'career-map.h.position': 'Position',
    'career-map.h.initials': 'Initialen',
    'career-map.path': 'Karriere',
    'career-map.hit': 'Richtig',
    'career-map.miss': 'Falsch',
    'career-map.hitMsg': 'Ja, das ist der Spieler.',
    'career-map.newHint': 'Neuer Hinweis: {hint}.',
    'career-map.placeholder': 'Spieler nennen…',
    'career-map.none': 'Keine Karriere in diesen Daten.',
    'career-map.loan': 'Leihe',
  },
});

/* ---------- map data ---------- */

const mapCache = new Map();
/** maps/<region>.json, served at /maps/ (the same relative path from every game page). */
function loadMap(region) {
  if (!mapCache.has(region)) {
    mapCache.set(region, fetch(new URL(`../../../maps/${region}.json`, import.meta.url)).then((r) => {
      if (!r.ok) throw new Error(`maps/${region}.json: HTTP ${r.status}`);
      return r.json();
    }));
  }
  return mapCache.get(region);
}

/* ---------- SVG helpers (createElementNS; no innerHTML, no inline styles) ---------- */

function svgEl(tag, attrs = {}, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) node.setAttribute(k, String(v));
  for (const c of children) if (c) node.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return node;
}

/** Star points around (x, y). */
function starPoints(x, y, R) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? R : R * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(x + r * Math.cos(a)).toFixed(1)},${(y + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

/**
 * Map position of every stop. A club visited again later (not right after) is nudged sideways so both stars stay
 * visible; consecutive stops in the same city stay put and are joined by a loop.
 */
function stopPositions(stops, proj) {
  const counts = new Map();
  const out = [];
  stops.forEach((s, i) => {
    const [x, y] = projectPoint(s.lat, s.lng, proj);
    const key = `${Math.round(x)}:${Math.round(y)}`;
    const n = counts.get(key) ?? 0;
    counts.set(key, n + 1);
    // every later visit to an already used place gets its own star, fanned out around it, so no star hides another
    const angle = -Math.PI / 4 + (n - 1) * (Math.PI / 3);
    out.push(n > 0 ? { x: x + Math.cos(angle) * STAR * 2.2, y: y + Math.sin(angle) * STAR * 2.2 } : { x, y });
  });
  return out;
}

/** Quadratic arrow from a to b, stopping at the star edges; a loop when both stops are in the same place. */
function arrowPath(a, b) {
  const dx = b.x - a.x; const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) {
    const { x, y } = a;
    return `M${(x + STAR * 0.35).toFixed(1)} ${(y - STAR * 0.8).toFixed(1)}`
      + ` C${(x + STAR * 3.4).toFixed(1)} ${(y - STAR * 2.6).toFixed(1)} ${(x + STAR * 3.4).toFixed(1)} ${(y + STAR * 2.6).toFixed(1)}`
      + ` ${(x + STAR * 0.35).toFixed(1)} ${(y + STAR * 0.8).toFixed(1)}`;
  }
  const ux = dx / len; const uy = dy / len;
  const off = STAR + 6;
  const sx = a.x + ux * off; const sy = a.y + uy * off;
  const ex = b.x - ux * off; const ey = b.y - uy * off;
  const bend = Math.min(0.2 * len, 110);
  const cx = (sx + ex) / 2 - uy * bend; const cy = (sy + ey) / 2 + ux * bend;
  return `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
}

/** The map: sea, land, arrows (drawn in, once), stars with number badges, year labels (shown from hint 1). */
function buildMap(map, stops) {
  const proj = map.proj;
  const pos = stopPositions(stops, proj);
  const arrows = [];
  const arrowLayer = svgEl('g', { class: 'cm-arrows' });
  for (let i = 0; i < stops.length - 1; i++) {
    const loan = stops[i + 1].loan;
    const path = svgEl('path', {
      class: `cm-arrow${loan ? ' cm-arrow--loan' : ''}`, d: arrowPath(pos[i], pos[i + 1]),
      'marker-end': 'url(#cm-head)',
    });
    arrowLayer.append(path);
    arrows.push({ path, index: i });
  }

  const starLayer = svgEl('g', { class: 'cm-stops' });
  const yearLayer = svgEl('g', { class: 'cm-years' });
  const sizes = stops.map((s) => (s.medals ? STAR * (0.85 + 0.15 * Math.min(s.medals, 4)) : STAR));
  // number badges first: year labels must not cover them (or each other)
  const taken = stops.map((_, i) => {
    const bx = pos[i].x + sizes[i] * 0.8; const by = pos[i].y - sizes[i] * 0.8;
    return { x0: bx - BADGE, x1: bx + BADGE, y0: by - BADGE, y1: by + BADGE };
  });
  stops.forEach((s, i) => {
    const size = sizes[i];
    const { x, y } = pos[i];
    const bx = taken[i].x0 + BADGE; const by = taken[i].y0 + BADGE;
    starLayer.append(
      svgEl('polygon', { class: `cm-star${i === 0 ? ' cm-star--first' : ''}`, points: starPoints(x, y, size) }),
      svgEl('circle', { class: 'cm-badge', cx: bx.toFixed(1), cy: by.toFixed(1), r: BADGE }),
      svgEl('text', { class: 'cm-badge-num', x: bx.toFixed(1), y: by.toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, String(i + 1)),
    );
  });
  stops.forEach((s, i) => {
    const { x, y } = pos[i];
    const text = L.yearsOf(s);
    const half = (text.length * YEAR_SIZE * 0.3) + 6;
    const base = y + sizes[i] + YEAR_SIZE + 4;
    const box = { x0: x - half, x1: x + half, y0: base - YEAR_SIZE, y1: base + 6 };
    const clash = taken.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0);
    if (clash) return;
    taken.push(box);
    yearLayer.append(svgEl('text', { class: 'cm-year', x: x.toFixed(1), y: base.toFixed(1), 'text-anchor': 'middle' }, text));
  });

  const W = proj.width; const H = proj.height;
  const svg = svgEl('svg', {
    class: 'cm-svg', viewBox: map.viewBox, role: 'img', 'aria-label': t('career-map.mapLabel'),
    preserveAspectRatio: 'xMidYMid meet',
  },
  svgEl('defs', {},
    svgEl('marker', { id: 'cm-head', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 3.2, markerHeight: 3.2, markerUnits: 'strokeWidth', orient: 'auto' },
      svgEl('path', { class: 'cm-head', d: 'M0 0L10 5L0 10z' }))),
  svgEl('rect', { class: 'cm-sea', x: 0, y: 0, width: W, height: H }),
  svgEl('g', { class: 'cm-land' }, ...map.paths.map((d) => svgEl('path', { class: 'cm-country', d }))),
  arrowLayer, starLayer, yearLayer);
  return { svg, arrows };
}

/** Arrows are drawn in order: each one starts when the previous stop is reached. Dash length comes from the path. */
function animateArrows(arrows) {
  for (const { path, index } of arrows) {
    const len = path.getTotalLength ? path.getTotalLength() : 200;
    setVars(path, { '--len': String(Math.ceil(len)), '--delay': `${(index * 0.35).toFixed(2)}s` });
  }
}

/* ---------- text pieces ---------- */

/** Club (team monogram + name + city) or host city (flag + name) of a stop. */
function stopLabel(stop, lang) {
  if (stop.team) {
    return el('span', { class: 'cm-club' }, teamBadge(stop.team, { size: 'sm' }),
      el('span', { class: 'cm-club__text' },
        el('strong', {}, stop.team.name),
        el('span', { class: 'cm-club__city' }, stop.loan ? `${stop.city} · ${t('career-map.loan')}` : stop.city)));
  }
  return el('span', { class: 'cm-club' },
    el('span', { class: 'cm-flag', 'aria-hidden': 'true' }, flag(stop.country)),
    el('span', { class: 'cm-club__text' },
      el('strong', {}, stop.city),
      el('span', { class: 'cm-club__city' }, countryName(stop.country, lang))));
}

function hintName(index, sport) {
  const key = L.HINTS[index] === 'clubs' && L.isOlympics(sport) ? 'hosts' : L.HINTS[index];
  return t(`career-map.h.${key}`);
}

/* ---------- game ---------- */

bootGame({
  id: GAME,
  async render(ctx) {
    const data = await loadSport(ctx.sport);
    const puzzle = L.makePuzzle(data, ctx.sport, ctx.rng);
    if (!puzzle) {
      ctx.root.append(el('div', { class: 'notice' }, el('span', { 'data-icon': 'alert' }), el('span', { class: 'notice__text' }, t('career-map.none'))));
      return undefined;
    }
    const map = await loadMap(puzzle.region);
    const answer = puzzle.answer;
    const lang = getLang();
    const sportName = tx(sportById(ctx.sport)?.name);

    const saved = ctx.mode === 'daily' ? loadProgress(GAME, ctx.sport, ctx.dateKey) : null;
    const state = {
      guesses: Array.isArray(saved?.guesses)
        ? saved.guesses.filter((g) => g && typeof g.id === 'string').map((g) => ({ id: g.id, name: String(g.name ?? ''), hit: !!g.hit }))
        : [],
    };
    const exclude = new Set(state.guesses.map((g) => g.id));

    const { svg, arrows } = buildMap(map, puzzle.stops);
    const figure = el('figure', { class: 'card cm-map' }, svg, el('figcaption', { class: 'cm-map__legend' }, t('career-map.legend')));

    const counter = el('p', { class: 'counter' });
    const status = el('p', { class: 'cm-status', 'aria-live': 'polite' });
    const guessList = el('ol', { class: 'cm-guesses' });
    const hintCount = el('p', { class: 'cm-hints__count hint' });
    const hintsBox = el('div', { class: 'cm-hints' });
    const search = createSearch({
      items: data.players.map((p) => ({ id: p.id, names: p.names, label: p.name, fame: p.fame })),
      exclude, placeholder: t('career-map.placeholder'), onPick: (item) => onGuess(item),
    });
    const side = el('div', { class: 'panel cm-side' },
      el('div', { class: 'toolbar' }, counter),
      search.node,
      status,
      guessList,
      el('h2', { class: 'cm-side__title' }, t('career-map.hints')),
      hintCount,
      hintsBox);
    ctx.root.append(el('div', { class: 'cm-layout' }, figure, side));

    function summaryNode() {
      return el('div', { class: 'cm-summary' },
        el('p', { class: 'cm-summary__title' }, t('career-map.path')),
        el('ol', { class: 'cm-summary__list' }, puzzle.stops.map((s) => el('li', {},
          el('span', { class: 'cm-years-col' }, L.yearsOf(s)), stopLabel(s, lang)))));
    }

    function buildResult(won) {
      const guessesUsed = state.guesses.length;
      return {
        won, ...L.scoreOf({ won, guessesUsed }), higherIsBetter: false,
        answer: answer.name,
        summary: summaryNode(),
        shareText: L.shareText({ sport: sportName, puzzleNo: ctx.puzzleNo, won, guessesUsed }),
      };
    }

    /** Everything that depends on the guesses: counter, guess list, hints panel, map labels. */
    function paint(message = '') {
      const { done, won } = L.outcome(state.guesses);
      const wrong = L.wrongCount(state.guesses);
      const shown = L.hintsRevealed(wrong);
      counter.textContent = done ? t(won ? 'won' : 'lost') : t('guessesLeft', { n: L.MAX_GUESSES - state.guesses.length });
      status.textContent = message;
      status.hidden = !message;
      guessList.hidden = !state.guesses.length;

      guessList.replaceChildren(...state.guesses.map((g) => el('li', { class: `cm-guess cm-guess--${g.hit ? 'ok' : 'bad'}` },
        el('span', { 'data-icon': g.hit ? 'check' : 'x', 'aria-hidden': 'true' }),
        el('span', { class: 'cm-guess__name' }, g.name),
        el('span', { class: 'cm-guess__state' }, t(g.hit ? 'career-map.hit' : 'career-map.miss')))));

      const rows = [];
      const row = (label, value, on) => el('div', { class: 'cm-row' },
        el('span', { class: 'cm-row__label' }, label),
        el('span', { class: `cm-row__value${on ? '' : ' cm-row__value--hidden'}` }, on ? value : '—'));
      rows.push(row(hintName(0, ctx.sport), puzzle.stops.map(L.yearsOf).join(' · '), shown.years));
      rows.push(row(hintName(1, ctx.sport), el('span', { class: 'cm-stop-list' }, puzzle.stops.map((s) => stopLabel(s, lang))), shown.clubs));
      rows.push(row(t('career-map.h.nationality'), `${flag(answer.nationality?.[0])} ${countryName(answer.nationality?.[0], lang)}`.trim(), shown.nationality));
      rows.push(row(t('career-map.h.position'), (answer.positions ?? []).join(' · '), shown.position));
      rows.push(row(t('career-map.h.initials'), L.initialsOf(answer.name), shown.initials));
      hintsBox.replaceChildren(...rows);
      paintIcons(guessList);
      hintCount.textContent = wrong >= L.HINTS.length ? t('career-map.hintsDone') : t('career-map.hintsCount', { n: wrong });
      svg.classList.toggle('cm-svg--years', shown.years);
    }

    function onGuess(item) {
      if (L.outcome(state.guesses).done) return;
      const hit = item.id === answer.id;
      state.guesses.push({ id: item.id, name: item.label, hit });
      exclude.add(item.id);
      if (ctx.mode === 'daily') saveProgress(GAME, ctx.sport, ctx.dateKey, state);
      const wrong = L.wrongCount(state.guesses);
      let message = hit ? t('career-map.hitMsg') : '';
      if (!hit && wrong <= L.HINTS.length) message = t('career-map.newHint', { hint: hintName(wrong - 1, ctx.sport) });
      paint(message);
      const { done, won } = L.outcome(state.guesses);
      if (done) {
        search.setDisabled(true);
        ctx.finish(buildResult(won));
      }
    }

    paint();
    animateArrows(arrows);
    const { done, won } = L.outcome(state.guesses);
    if (done) {
      search.setDisabled(true);
      ctx.showFinished(buildResult(won));
    }
    return undefined;
  },
});
