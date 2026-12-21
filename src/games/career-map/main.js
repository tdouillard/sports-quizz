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
/* Sizes are in full-map units (the maps are 1000 units wide). The map zooms in on the stops, so every size is multiplied
   by u = (zoomed width / full width): stars, badges and season tags keep the same size on screen, and the zoom spreads
   the stops out. CSS sizes use the same factor through --cm-u (career-map.css). */
const STAR = 22; // star radius
const BADGE = 15; // number badge radius
const YEAR_SIZE = 18; // season tag text size; tags that would collide with an earlier one are left out
const MIN_ZOOM_SPAN = 0.3; // the zoomed box is at least this share of the region's width
const ZOOM_PAD = 80; // room around the outermost stops (stars, badges, tags)
const ZOOM_STEP = 2; // each zoom button multiplies the zoom by this
const MAX_ZOOM = 8; // deepest zoom, relative to the fitted view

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
    'career-map.h.sport': 'Sport',
    'career-map.h.born': 'Born',
    'career-map.h.initials': 'Initials',
    'career-map.path': 'Career path',
    'career-map.hit': 'Correct',
    'career-map.miss': 'Wrong',
    'career-map.hitMsg': 'Yes, that is the player.',
    'career-map.newHint': 'New hint: {hint}.',
    'career-map.placeholder': 'Name the player…',
    'career-map.zoomIn': 'Zoom in',
    'career-map.zoomOut': 'Zoom out',
    'career-map.zoomReset': 'Reset view',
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
    'career-map.h.sport': 'Sport',
    'career-map.h.born': 'Naissance',
    'career-map.h.initials': 'Initiales',
    'career-map.path': 'Parcours',
    'career-map.hit': 'Bon joueur',
    'career-map.miss': 'Raté',
    'career-map.hitMsg': 'Oui, c’est le joueur.',
    'career-map.newHint': 'Nouvel indice : {hint}.',
    'career-map.placeholder': 'Nommez le joueur…',
    'career-map.zoomIn': 'Zoomer',
    'career-map.zoomOut': 'Dézoomer',
    'career-map.zoomReset': 'Vue initiale',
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
    'career-map.h.sport': 'Sportart',
    'career-map.h.born': 'Geboren',
    'career-map.h.initials': 'Initialen',
    'career-map.path': 'Karriere',
    'career-map.hit': 'Richtig',
    'career-map.miss': 'Falsch',
    'career-map.hitMsg': 'Ja, das ist der Spieler.',
    'career-map.newHint': 'Neuer Hinweis: {hint}.',
    'career-map.placeholder': 'Spieler nennen…',
    'career-map.zoomIn': 'Vergrößern',
    'career-map.zoomOut': 'Verkleinern',
    'career-map.zoomReset': 'Ansicht zurücksetzen',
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
 * Map position of every stop, in map units, for stars of radius R. A club visited again later (not right after) is
 * nudged sideways so both stars stay visible; consecutive stops in the same city stay put and are joined by a loop.
 */
function stopPositions(stops, proj, R) {
  const counts = new Map();
  const out = [];
  stops.forEach((s) => {
    const [x, y] = projectPoint(s.lat, s.lng, proj);
    const key = `${Math.round(x)}:${Math.round(y)}`;
    const n = counts.get(key) ?? 0;
    counts.set(key, n + 1);
    // every later visit to an already used place gets its own star, fanned out around it, so no star hides another
    const angle = -Math.PI / 4 + (n - 1) * (Math.PI / 3);
    out.push(n > 0 ? { x: x + Math.cos(angle) * R * 2.2, y: y + Math.sin(angle) * R * 2.2 } : { x, y });
  });
  return out;
}

/**
 * The part of the map to draw: the whole region, or a box around the stops with the same aspect ratio, so the stops
 * spread out instead of piling up (a career in one country is then drawn large, not as a dot in the world).
 */
function fitView(stops, proj) {
  const W = proj.width; const H = proj.height;
  const pts = stops.map((s) => projectPoint(s.lat, s.lng, proj));
  const x0 = Math.min(...pts.map((p) => p[0])) - ZOOM_PAD; const x1 = Math.max(...pts.map((p) => p[0])) + ZOOM_PAD;
  const y0 = Math.min(...pts.map((p) => p[1])) - ZOOM_PAD; const y1 = Math.max(...pts.map((p) => p[1])) + ZOOM_PAD;
  const w = Math.max(x1 - x0, ((y1 - y0) * W) / H, W * MIN_ZOOM_SPAN);
  if (w >= W * 0.8) return { x: 0, y: 0, w: W, h: H };
  const h = (w * H) / W;
  const x = Math.min(Math.max((x0 + x1) / 2 - w / 2, 0), W - w);
  const y = Math.min(Math.max((y0 + y1) / 2 - h / 2, 0), H - h);
  return { x, y, w, h };
}

/** Keeps a view box of width w (same aspect ratio) with its centre at c, inside the map. */
function clampView(c, w, proj) {
  const W = proj.width; const H = proj.height;
  const h = (w * H) / W;
  const x = Math.min(Math.max(c.x - w / 2, 0), W - w);
  const y = Math.min(Math.max(c.y - h / 2, 0), H - h);
  return { x, y, w, h };
}

/**
 * The part of the map to draw: the fitted view (zoom 1), or a smaller box around `center` (zoom > 1, in map units).
 * Zoom divides the width of the fitted view, so the stops spread out while stars keep their on-screen size.
 */
function viewOf(stops, proj, zoom = 1, center = null) {
  const base = fitView(stops, proj);
  if (zoom <= 1) return base;
  const c = center ?? { x: base.x + base.w / 2, y: base.y + base.h / 2 };
  return clampView(c, base.w / zoom, proj);
}

/** Quadratic arrow from a to b, stopping at the star edges (R = star radius); a loop when both stops are in one place. */
function arrowPath(a, b, R) {
  const dx = b.x - a.x; const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) {
    const { x, y } = a;
    return `M${(x + R * 0.35).toFixed(1)} ${(y - R * 0.8).toFixed(1)}`
      + ` C${(x + R * 3.4).toFixed(1)} ${(y - R * 2.6).toFixed(1)} ${(x + R * 3.4).toFixed(1)} ${(y + R * 2.6).toFixed(1)}`
      + ` ${(x + R * 0.35).toFixed(1)} ${(y + R * 0.8).toFixed(1)}`;
  }
  const ux = dx / len; const uy = dy / len;
  const off = R + R * 0.3;
  const sx = a.x + ux * off; const sy = a.y + uy * off;
  const ex = b.x - ux * off; const ey = b.y - uy * off;
  const bend = Math.min(0.2 * len, R * 5);
  const cx = (sx + ex) / 2 - uy * bend; const cy = (sy + ey) / 2 + ux * bend;
  return `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
}

/** The map: sea, land, arrows (drawn in, once), stars with number badges, year labels (shown from hint 1). */
function buildMap(map, stops, zoom = 1, center = null, still = false) {
  const proj = map.proj;
  const view = viewOf(stops, proj, zoom, center);
  const u = view.w / proj.width; // map units per full-map unit (1 = the whole region)
  const R = STAR * u; const B = BADGE * u; const FS = YEAR_SIZE * u;
  const pos = stopPositions(stops, proj, R);
  const arrows = [];
  const arrowLayer = svgEl('g', { class: 'cm-arrows' });
  for (let i = 0; i < stops.length - 1; i++) {
    const loan = stops[i + 1].loan;
    const path = svgEl('path', {
      class: `cm-arrow${loan ? ' cm-arrow--loan' : ''}`, d: arrowPath(pos[i], pos[i + 1], R),
      'marker-end': 'url(#cm-head)',
    });
    arrowLayer.append(path);
    arrows.push({ path, index: i });
  }

  const starLayer = svgEl('g', { class: 'cm-stops' });
  const yearLayer = svgEl('g', { class: 'cm-years' });
  const sizes = stops.map((s) => (s.medals ? R * (0.85 + 0.15 * Math.min(s.medals, 4)) : R));
  // number badges first: season tags must not cover them (or each other)
  const taken = stops.map((_, i) => {
    const bx = pos[i].x + sizes[i] * 0.8; const by = pos[i].y - sizes[i] * 0.8;
    return { x0: bx - B, x1: bx + B, y0: by - B, y1: by + B };
  });
  stops.forEach((s, i) => {
    const size = sizes[i];
    const { x, y } = pos[i];
    const bx = taken[i].x0 + B; const by = taken[i].y0 + B;
    starLayer.append(
      svgEl('polygon', { class: `cm-star${i === 0 ? ' cm-star--first' : ''}`, points: starPoints(x, y, size) }),
      svgEl('circle', { class: 'cm-badge', cx: bx.toFixed(1), cy: by.toFixed(1), r: B.toFixed(2) }),
      svgEl('text', { class: 'cm-badge-num', x: bx.toFixed(1), y: by.toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, String(i + 1)),
    );
  });
  // season tag: a pebble pill right under its star (the number and the season read as one vertical stack)
  stops.forEach((s, i) => {
    const { x, y } = pos[i];
    const text = L.yearsOf(s);
    const h = FS * 1.6;
    const w = text.length * FS * 0.62 + FS * 0.9;
    const top = y + sizes[i] + FS * 0.25;
    const box = { x0: x - w / 2, x1: x + w / 2, y0: top, y1: top + h };
    const clash = taken.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0);
    if (clash) return;
    taken.push(box);
    yearLayer.append(
      svgEl('rect', { class: 'cm-tag', x: box.x0.toFixed(1), y: top.toFixed(1), width: w.toFixed(1), height: h.toFixed(1), rx: (h / 2).toFixed(1) }),
      svgEl('text', { class: 'cm-year', x: x.toFixed(1), y: (top + h / 2).toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, text),
    );
  });

  const W = proj.width; const H = proj.height;
  const svg = svgEl('svg', {
    class: `cm-svg${still ? ' cm-svg--still' : ''}${zoom > 1 ? ' cm-svg--zoomed' : ''}`, viewBox: `${view.x.toFixed(1)} ${view.y.toFixed(1)} ${view.w.toFixed(1)} ${view.h.toFixed(1)}`,
    role: 'img', 'aria-label': t('career-map.mapLabel'), preserveAspectRatio: 'xMidYMid meet',
  },
  svgEl('defs', {},
    svgEl('marker', { id: 'cm-head', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 3.2, markerHeight: 3.2, markerUnits: 'strokeWidth', orient: 'auto' },
      svgEl('path', { class: 'cm-head', d: 'M0 0L10 5L0 10z' }))),
  svgEl('rect', { class: 'cm-sea', x: 0, y: 0, width: W, height: H }),
  svgEl('g', { class: 'cm-land' }, ...map.paths.map((d) => svgEl('path', { class: 'cm-country', d }))),
  arrowLayer, starLayer, yearLayer);
  setVars(svg, { '--cm-u': u.toFixed(4) });
  return { svg, arrows, view };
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

/** The map's marker for stop i: a star (the first stop in the accent colour) with its number badge. */
function stopMarker(i) {
  return el('span', { class: `cm-marker${i === 0 ? ' cm-marker--first' : ''}`, 'aria-hidden': 'true' },
    el('span', { class: 'cm-marker__star', 'data-icon': 'star' }),
    el('span', { class: 'cm-marker__num' }, String(i + 1)));
}

function hintName(index, sport) {
  let key = L.HINTS[index];
  if (key === 'clubs' && L.isOlympics(sport)) key = 'hosts';
  if (key === 'position' && L.isOlympics(sport)) key = 'born'; // Olympics: the sport is always shown, this slot gives the birth date
  return t(`career-map.h.${key}`);
}

/** Birth date: "30 December 1984" for a full ISO date, just the year when that is all we know. */
function bornLabel(born, lang) {
  const s = String(born ?? '');
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(`${s.slice(0, 10)}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString(lang, { dateStyle: 'long', timeZone: 'UTC' });
  }
  return /^\d{4}/.test(s) ? s.slice(0, 4) : '—';
}

/** Olympic "position" is the sport slug ("gymnastics", "tug-of-war"): shown as "Gymnastics", "Tug of war". */
const sportLabel = (slug) => {
  const s = String(slug ?? '').replace(/-/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Nationality: the flag image, then the country name (a flag emoji does not render on Windows, see badge.js). */
function countryNode(code, lang) {
  if (!code) return '—';
  return el('span', { class: 'cm-country-name' }, flag(code), el('span', {}, countryName(code, lang)));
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

    /* Zoom: the map is rebuilt at each level (star and arrow sizes follow the zoom); panning only moves the view box. */
    let built = buildMap(map, puzzle.stops);
    let svg = built.svg; let arrows = built.arrows; let view = built.view;
    let zoom = 1; let center = null; let yearsOn = false;
    const zoomButton = (key, icon, onClick) => el('button', {
      type: 'button', class: 'cm-zoom__btn', 'aria-label': t(key), title: t(key), onclick: onClick,
    }, el('span', { 'aria-hidden': 'true' }, icon));
    /* focus: map point to zoom around (double-click); default: keep the current centre */
    const setZoom = (next, focus = null) => {
      zoom = Math.min(MAX_ZOOM, Math.max(1, next));
      const wantCenter = zoom > 1 ? (focus ?? center) : null;
      built = buildMap(map, puzzle.stops, zoom, wantCenter, true);
      svg.replaceWith(built.svg);
      svg = built.svg; arrows = built.arrows; view = built.view;
      center = zoom > 1 ? { x: view.x + view.w / 2, y: view.y + view.h / 2 } : null;
      svg.classList.toggle('cm-svg--years', yearsOn);
      animateArrows(arrows);
      attachPan(svg);
    };
    const zoomBar = el('div', { class: 'cm-zoom' },
      zoomButton('career-map.zoomOut', '−', () => setZoom(zoom / ZOOM_STEP)),
      zoomButton('career-map.zoomReset', '⌂', () => setZoom(1)),
      zoomButton('career-map.zoomIn', '+', () => setZoom(zoom * ZOOM_STEP)));
    /* Drag to pan when zoomed: moves the view box only, so sizes and positions stay as they are. */
    function attachPan(node) {
      let drag = null;
      // the browser would otherwise select the SVG or start a native image drag while the map is being panned
      node.addEventListener('mousedown', (e) => { if (zoom > 1 || e.detail > 1) e.preventDefault(); });
      node.addEventListener('dragstart', (e) => e.preventDefault());
      // double-click / double-tap zooms one step in, around the point that was clicked
      node.addEventListener('dblclick', (e) => {
        const r = node.getBoundingClientRect();
        setZoom(zoom * ZOOM_STEP, {
          x: view.x + ((e.clientX - r.left) / r.width) * view.w,
          y: view.y + ((e.clientY - r.top) / r.height) * view.h,
        });
      });
      node.addEventListener('pointerdown', (e) => {
        if (zoom <= 1) return;
        drag = { x: e.clientX, y: e.clientY, view: { ...view } };
        node.setPointerCapture(e.pointerId);
      });
      node.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const scale = drag.view.w / node.getBoundingClientRect().width;
        const next = clampView({
          x: drag.view.x + drag.view.w / 2 - (e.clientX - drag.x) * scale,
          y: drag.view.y + drag.view.h / 2 - (e.clientY - drag.y) * scale,
        }, drag.view.w, map.proj);
        view = next;
        center = { x: next.x + next.w / 2, y: next.y + next.h / 2 };
        node.setAttribute('viewBox', `${next.x.toFixed(1)} ${next.y.toFixed(1)} ${next.w.toFixed(1)} ${next.h.toFixed(1)}`);
      });
      const stop = () => { drag = null; };
      node.addEventListener('pointerup', stop);
      node.addEventListener('pointercancel', stop);
    }
    attachPan(svg);
    const figure = el('figure', { class: 'card cm-map' }, svg, zoomBar, el('figcaption', { class: 'cm-map__legend' }, t('career-map.legend')));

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
      // seasons and clubs: one line per stop, marked with the same star and number as on the map
      rows.push(row(hintName(0, ctx.sport), el('ol', { class: 'cm-stop-list' }, puzzle.stops.map((s, i) => el('li', { class: 'cm-stop' },
        stopMarker(i),
        el('span', { class: 'pb-tag pb-tag--flat cm-season' }, L.yearsOf(s))))), shown.years));
      rows.push(row(hintName(1, ctx.sport), el('ol', { class: 'cm-stop-list' }, puzzle.stops.map((s, i) => el('li', { class: 'cm-stop' },
        stopMarker(i),
        stopLabel(s, lang)))), shown.clubs));
      rows.push(row(t('career-map.h.nationality'), countryNode(answer.nationality?.[0], lang), shown.nationality));
      const positions = answer.positions ?? [];
      if (L.isOlympics(ctx.sport)) rows.unshift(row(t('career-map.h.sport'), sportLabel(positions[0]), true)); // given from the start
      rows.push(row(hintName(3, ctx.sport), L.isOlympics(ctx.sport) ? bornLabel(answer.born, lang) : positions.join(' · '), shown.position));
      rows.push(row(t('career-map.h.initials'), L.initialsOf(answer.name), shown.initials));
      hintsBox.replaceChildren(...rows);
      paintIcons(guessList);
      paintIcons(hintsBox);
      hintCount.textContent = wrong >= L.HINTS.length ? t('career-map.hintsDone') : t('career-map.hintsCount', { n: wrong });
      yearsOn = shown.years;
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
