/* Mini game previews and sport line art for the home page cards. A port of the approved mock: each preview is a
   frozen moment of its game, filled with the sport's own vocabulary (the mystery columns of attributes.js, the
   higher-lower metrics, the league-pick choices of questions.js). Generic shapes only: no logos, no club or league marks.

   CSP: no style attributes anywhere. Dynamic colours and sizes go through setVars() (CSSOM); SVG geometry is attributes. */

import { el, setVars } from '../ui/dom.js';
import { tx } from '../engine/i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const L = (en, fr = en, de = en) => ({ en, fr, de });

/* ---------- helpers ---------- */

/** Stroke icon, painted later by paintIcons(). Its size comes from the --art-ic variable (see styles/home-art.css). */
const icon = (name, cls = 'art-ic') => el('span', { class: cls, 'data-icon': name });

const cellClass = (status) => (status ? `art-sq art-${status}` : 'art-sq');

function svgNode(tag, attrs = {}, ...kids) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  for (const kid of kids) {
    if (kid == null) continue;
    node.append(typeof kid === 'object' ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

/* ---------- surface line art (one per sport, behind the tabs, hero and cards) ---------- */

const DECOR = {
  nba: [
    ['circle', { cx: 150, cy: 85, r: 34 }],
    ['path', { d: 'M150 0v170' }],
    ['path', { d: 'M0 50h60v70H0' }],
    ['path', { d: 'M300 50h-60v70h60' }],
    ['path', { d: 'M0 20a110 110 0 0 1 0 130M300 20a110 110 0 0 0 0 130' }],
  ],
  football: [
    ['rect', { x: 6, y: 6, width: 288, height: 158 }],
    ['path', { d: 'M150 6v158' }],
    ['circle', { cx: 150, cy: 85, r: 28 }],
    ['rect', { x: 6, y: 45, width: 40, height: 80 }],
    ['rect', { x: 254, y: 45, width: 40, height: 80 }],
  ],
  /* a medal and a podium: generic, deliberately not the five-ring emblem */
  olympics: [
    ['path', { d: 'M20 170v-40h50v-25h50v25h50v40' }],
    ['circle', { cx: 230, cy: 60, r: 26 }],
    ['circle', { cx: 230, cy: 60, r: 17, 'stroke-dasharray': '2 4' }],
    ['path', { d: 'M216 36L206 8h16l8 26 8-26h16l-10 28' }],
    ['circle', { cx: 60, cy: 40, r: 5 }],
    ['circle', { cx: 110, cy: 22, r: 3 }],
    ['circle', { cx: 268, cy: 124, r: 4 }],
  ],
  lol: [
    ['path', { d: 'M10 160 L290 10' }],
    ['path', { d: 'M10 10 L10 160 L290 160' }],
    ['path', { d: 'M10 10 L290 10 L290 160' }],
    ['path', { d: 'M60 40 Q150 100 240 130', 'stroke-dasharray': '4 6' }],
    ['polygon', { points: '22,148 34,141 34,127 22,120 10,127 10,141' }],
    ['polygon', { points: '278,22 290,29 290,43 278,50 266,43 266,29' }],
  ],
};

/** Sport line art: an SVG with class "decor" (absolute, stroke only, sized by the CSS). Unknown sport: empty art. */
export function sportDecor(sportId) {
  const svg = svgNode('svg', {
    class: 'decor',
    viewBox: '0 0 300 170',
    preserveAspectRatio: 'xMidYMid slice',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  const shapes = Object.hasOwn(DECOR, sportId) ? DECOR[sportId] : [];
  for (const [tag, attrs] of shapes) svg.append(svgNode(tag, attrs));
  return svg;
}

/* ---------- per-sport vocabulary ---------- */

/* Swatches: { dot: colour } for a coloured dot, { flag: [a, b, c] } for a tricolour (three vertical stripes). */
const SPORTS = {
  nba: {
    /* mystery: the NBA attributes in src/games/mystery/attributes.js (position, conference, born, height, last team) */
    myst: [L('POS'), L('CONF'), L('BORN', 'NAISS.', 'GEB.'), L('HT', 'TAILLE', 'GRÖ.'), L('TEAM', 'ÉQUIPE', 'TEAM')],
    mystRows: [['no', 'ok', 'near', 'no', 'no'], ['ok', 'ok', 'ok', 'near', 'no']],
    xg: { cols: [{ dot: '#e8743b' }, { dot: '#6d28d9' }, { dot: '#16a34a' }], rows: [L('MVP'), L('RING'), L('ALL★')] },
    group: { colour: '#fbbf24', label: L('SAME DRAFT', 'MÊME DRAFT', 'GLEICHER DRAFT') },
    list: { title: L('Champions', 'Champions', 'Meister'), sub: L('2015–24') },
    map: [[60, 70], [150, 50], [215, 105], [250, 60]],
    /* league-pick: team-conf */
    pick: { prompt: L('Which conference?', 'Quelle conférence ?', 'Welche Conference?'), options: [L('EAST', 'EST', 'OST'), L('WEST', 'OUEST', 'WEST')] },
    /* higher-lower: nba-points (PTS per game) */
    hl: [{ value: '27.1', label: L('PTS / GAME', 'PTS / MATCH', 'PKT. / SPIEL') }, { value: '?', label: L('PTS / GAME', 'PTS / MATCH', 'PKT. / SPIEL') }],
  },
  football: {
    /* mystery: position, nationality, league, born, last club */
    myst: [L('POS'), L('NAT'), L('LEAGUE', 'LIGUE', 'LIGA'), L('BORN', 'NAISS.', 'GEB.'), L('CLUB', 'CLUB', 'VEREIN')],
    mystRows: [['no', 'near', 'no', 'ok', 'no'], ['near', 'ok', 'ok', 'ok', 'near']],
    xg: {
      cols: [{ flag: ['#1d4ed8', '#fff', '#dc2626'] }, { flag: ['#16a34a', '#fff', '#dc2626'] }, { flag: ['#111', '#dc2626', '#facc15'] }],
      rows: [L('UCL'), L('CUP'), L('GOLD')],
    },
    group: { colour: '#86efac', label: L('SAME CLUB', 'MÊME CLUB', 'SELBER VEREIN') },
    list: { title: L('Cup winners', 'Vainqueurs', 'Pokalsieger'), sub: L('since 2010', 'depuis 2010', 'seit 2010') },
    map: [[70, 40], [120, 75], [185, 55], [240, 100]],
    /* league-pick: club-league (short codes as in FOOTBALL_LEAGUES) */
    pick: { prompt: L('Which league?', 'Quelle ligue ?', 'Welche Liga?'), options: [L('PL'), L('LL')] },
    /* higher-lower: fb-goals */
    hl: [{ value: '31', label: L('GOALS', 'BUTS', 'TORE') }, { value: '?', label: L('GOALS', 'BUTS', 'TORE') }],
  },
  olympics: {
    /* mystery: sport, season, country, golds, born */
    myst: [L('SPORT'), L('SEASON', 'SAISON', 'SAISON'), L('COUNTRY', 'PAYS', 'LAND'), L('GOLDS', 'ORS', 'GOLD'), L('BORN', 'NAISS.', 'GEB.')],
    mystRows: [['near', 'no', 'no', 'near', 'ok'], ['ok', 'ok', 'near', 'ok', 'ok']],
    xg: {
      cols: [{ flag: ['#0055a4', '#fff', '#ef4135'] }, { flag: ['#000', '#dd0000', '#ffce00'] }, { flag: ['#fff', '#bc002d', '#fff'] }],
      rows: [L('GOLD', 'OR', 'GOLD'), L('SWIM', 'NAT.', 'SCHW.'), L('WINTER', 'HIVER', 'WINTER')],
    },
    group: { colour: '#fde047', label: L('HOST CITIES', 'VILLES HÔTES', 'GASTGEBER') },
    list: { title: L('Host cities', 'Villes hôtes', 'Gastgeberstädte'), sub: L('Summer', 'Été', 'Sommer') },
    map: [[50, 60], [120, 40], [200, 90], [255, 50]],
    /* league-pick: athlete-sport */
    pick: { prompt: L('Which sport?', 'Quel sport ?', 'Welche Sportart?'), options: [L('SWIM', 'NAT.', 'SCHW.'), L('ROWING', 'AVIRON', 'RUDERN')] },
    /* higher-lower: oly-golds */
    hl: [{ value: '8', label: L('GOLD MEDALS', 'MÉDAILLES OR', 'GOLDMEDAILLEN') }, { value: '?', label: L('GOLD MEDALS', 'MÉDAILLES OR', 'GOLDMEDAILLEN') }],
  },
  lol: {
    /* mystery: role, nationality, league, born, worlds appearances */
    myst: [L('ROLE', 'RÔLE', 'ROLLE'), L('NAT'), L('LEAGUE', 'LIGUE', 'LIGA'), L('BORN', 'NAISS.', 'GEB.'), L('WORLDS')],
    mystRows: [['no', 'ok', 'no', 'near', 'no'], ['near', 'ok', 'ok', 'ok', 'near']],
    xg: { cols: [{ dot: '#ef4444' }, { dot: '#0ea5e9' }, { dot: '#a855f7' }], rows: [L('WORLDS'), L('MSI'), L('MID')] },
    group: { colour: '#c4b5fd', label: L('SAME ROLE', 'MÊME RÔLE', 'GLEICHE ROLLE') },
    list: { title: L('World champions', 'Champions du monde', 'Weltmeister'), sub: L('every year', 'chaque année', 'jedes Jahr') },
    map: [[200, 50], [240, 80], [110, 60], [60, 100]],
    /* league-pick: team-region */
    pick: { prompt: L('Which region?', 'Quelle région ?', 'Welche Region?'), options: [L('LCK'), L('LEC')] },
    /* higher-lower: lol-worlds */
    hl: [{ value: '3', label: L('WORLDS TITLES', 'TITRES WORLDS', 'WORLDS-TITEL') }, { value: '?', label: L('WORLDS TITLES', 'TITRES WORLDS', 'WORLDS-TITEL') }],
  },
};

const HL_MORE = L('MORE', 'PLUS', 'MEHR');
const HL_LESS = L('LESS', 'MOINS', 'WENIGER');

/* ---------- mini previews ---------- */

/* Mystery: the silhouette and the guess table. Cells: ok (✓), near (arrow toward the answer), no. */
function mysteryArt(s) {
  const cell = (status) => el('span', { class: cellClass(status) },
    status === 'ok' ? icon('check') : status === 'near' ? icon('up') : null);
  return el('div', { class: 'art-mini art-myst' },
    el('div', { class: 'art-sil' }, '?'),
    el('div', { class: 'art-rows' },
      el('div', { class: 'art-row5 art-row5--hd' }, s.myst.map((h) => el('span', {}, tx(h)))),
      s.mystRows.map((row) => el('div', { class: 'art-row5' }, row.map(cell))),
      el('div', { class: 'art-row5' }, [0, 1, 2, 3, 4].map(() => cell(null)))));
}

/* Cross grid: column swatches (dots or flags), row labels, and ticked cells. */
function swatch(c) {
  if (c.flag) {
    const [a, b, c3] = c.flag;
    return setVars(el('span', { class: 'art-flag' }), { '--a': a, '--b': b, '--c': c3 });
  }
  return setVars(el('span', { class: 'art-dot' }), { '--c': c.dot });
}

function crossGridArt(s) {
  const cells = [el('span')];
  for (const c of s.xg.cols) cells.push(el('span', { class: 'art-xg-hd' }, swatch(c)));
  s.xg.rows.forEach((row, i) => {
    cells.push(el('span', { class: 'art-xg-hd' }, tx(row)));
    [0, 1, 2].forEach((j) => {
      const hit = (i + j) % 3 === 0;
      cells.push(el('span', { class: hit ? 'art-sq art-ok' : 'art-sq' }, hit ? icon('check') : null));
    });
  });
  return el('div', { class: 'art-mini art-xg' }, cells);
}

/* Connections: one solved group (coloured bar with its label) over twelve tiles, three of them selected. */
function connectionsArt(s) {
  const grp = setVars(el('span', { class: 'art-cn-grp' }, tx(s.group.label)), { '--c': s.group.colour });
  const tiles = Array.from({ length: 12 }, (_, i) => el('span', { class: [1, 4, 6].includes(i) ? 'art-sq art-sel' : 'art-sq' }));
  return el('div', { class: 'art-mini art-cn' }, grp, tiles);
}

/* Fill the list: numbered rows, some filled, some still blank, and a timer. */
function fillListArt(s) {
  const filled = [1, 1, 0, 1, 0];
  const rows = filled.map((f, i) => el('li', {},
    el('span', {}, `${i + 1}.`),
    setVars(el('i', { class: f ? 'art-fl-bar' : 'art-fl-bar art-fl-bar--blank' }), { '--w': `${60 + ((i * 23) % 40)}%` })));
  return el('div', { class: 'art-mini art-fl' },
    el('div', {},
      el('div', { class: 'art-fl-title' }, tx(s.list.title), ' ', el('span', { class: 'art-fl-sub' }, tx(s.list.sub))),
      el('ol', {}, rows)),
    el('div', { class: 'art-timer' }, '1:24'));
}

/* Career map: a land blob, a dashed route through the stops, and a question mark at the end. */
let arrowSeq = 0;
function careerMapArt(s) {
  const markerId = `art-arrow-${++arrowSeq}`;
  const svg = svgNode('svg', { class: 'art-mini art-cm', viewBox: '0 0 300 140', 'aria-hidden': 'true' });
  svg.append(svgNode('defs', {},
    svgNode('marker', { id: markerId, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto' },
      svgNode('path', { d: 'M0 0L10 5L0 10z', class: 'art-cm-arrow' }))));
  svg.append(svgNode('path', { class: 'art-cm-land', d: 'M20 40 Q60 10 120 25 T220 20 Q285 30 280 80 T230 125 Q150 135 90 120 T25 95 Z' }));
  const pts = s.map;
  pts.slice(0, -1).forEach((a, i) => {
    const b = pts[i + 1];
    svg.append(svgNode('path', {
      class: 'art-cm-path',
      'marker-end': `url(#${markerId})`,
      d: `M${a[0]} ${a[1]} Q${(a[0] + b[0]) / 2} ${Math.min(a[1], b[1]) - 30} ${b[0]} ${b[1]}`,
    }));
  });
  pts.forEach((a, i) => {
    const last = i === pts.length - 1;
    svg.append(svgNode('circle', { class: 'art-cm-stop', cx: a[0], cy: a[1], r: last ? 11 : 6 }));
    if (last) svg.append(svgNode('text', { class: 'art-cm-q', x: a[0] - 3.5, y: a[1] + 4 }, '?'));
  });
  return svg;
}

/* League pick: the question with a tiny silhouette, two answer cards (the second one picked), ten round dots. */
function leaguePickArt(s) {
  const [a, b] = s.pick.options;
  const dots = Array.from({ length: 10 }, (_, i) => el('i', { class: i < 3 ? 'art-wo-dot art-wo-dot--done' : 'art-wo-dot' }));
  return el('div', { class: 'art-mini art-wo' },
    el('div', { class: 'art-wo-q' }, el('span', { class: 'art-sil art-sil--xs' }), tx(s.pick.prompt)),
    el('div', { class: 'art-wo-opts' },
      el('span', { class: 'art-wo-opt' }, tx(a)),
      el('span', { class: 'art-wo-opt art-wo-opt--pick' }, tx(b))),
    el('div', { class: 'art-wo-dots' }, dots));
}

/* Higher or lower: two cards with one number each, the second hidden, and the MORE / LESS buttons. */
function higherLowerArt(s) {
  const [first, second] = s.hl;
  return el('div', { class: 'art-mini art-hl' },
    el('div', { class: 'art-hl-p' }, el('b', {}, first.value), el('small', {}, tx(first.label))),
    el('span', { class: 'art-hl-vs' }, 'VS'),
    el('div', { class: 'art-hl-p' },
      el('b', {}, second.value),
      el('small', {}, tx(second.label)),
      el('div', { class: 'art-hl-ud' },
        el('span', { class: 'art-hl-btn' }, icon('up'), tx(HL_MORE)),
        el('span', { class: 'art-hl-btn' }, icon('down'), tx(HL_LESS)))));
}

/* Logic grid (weekly): the grid only; the side text belongs to the card. Hints point from cell to cell. */
const LG_CELLS = ['found', '', 'right', '', 'found', 'down', '', '', 'found', '', '', 'found', 'left', '', '', '', '', '', 'up', 'found'];

function logicGridArt() {
  const cells = LG_CELLS.map((c) => {
    if (c === 'right' || c === 'left') {
      return el('span', { class: 'art-sq art-lg-hint' }, el('span', { class: 'art-ic art-lg-turn', 'data-icon': 'chevron', 'data-turn': c }));
    }
    if (c === 'down' || c === 'up') return el('span', { class: 'art-sq art-lg-hint' }, icon(c));
    return el('span', { class: c === 'found' ? 'art-sq art-lg-found' : 'art-sq' }, c === 'found' ? '★' : null);
  });
  return el('div', { class: 'art-lg' }, cells);
}

/* Photo memory (all sports): a row of numbered picture tiles, generic shapes only, and one blank tile with "?". */
const PM_PICTURES = [
  /* stadium outline */
  [['ellipse', { cx: 20, cy: 20, rx: 16, ry: 10 }], ['ellipse', { cx: 20, cy: 20, rx: 8, ry: 4.5 }]],
  /* ball */
  [['circle', { cx: 20, cy: 20, r: 13 }], ['path', { d: 'M20 13l4.5 3.3-1.7 5.2h-5.6l-1.7-5.2z' }], ['path', { d: 'M20 7v6M27 16l-6 1.3M24.5 31l-4.5-4.5M15.5 31l4.5-4.5M13 16l6 1.3' }]],
  /* medal */
  [['path', { d: 'M13 4h14l-4 10h-6z' }], ['circle', { cx: 20, cy: 25, r: 8 }], ['path', { d: 'M20 21.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z' }]],
  /* mountain */
  [['path', { d: 'M3 34L15 12l7 12 4-6 11 16z' }], ['path', { d: 'M15 12l-2.5 4 2.5-1 2.5 1z' }]],
];

function photoMemoryArt() {
  const tiles = PM_PICTURES.map((shapes, i) => el('span', { class: 'art-pm-tile' },
    el('b', { class: 'art-pm-n' }, String(i + 1)),
    svgNode('svg', { class: 'art-pm-svg', viewBox: '0 0 40 40', 'aria-hidden': 'true' },
      ...shapes.map(([tag, attrs]) => svgNode(tag, attrs)))));
  const blank = el('span', { class: 'art-pm-tile art-pm-tile--blank' },
    el('b', { class: 'art-pm-n' }, String(PM_PICTURES.length + 1)),
    el('span', { class: 'art-pm-q' }, '?'));
  return el('div', { class: 'art-mini art-pm' }, tiles, blank);
}

/* ---------- public API ---------- */

const BUILDERS = {
  mystery: mysteryArt,
  'cross-grid': crossGridArt,
  connections: connectionsArt,
  'fill-list': fillListArt,
  'career-map': careerMapArt,
  'league-pick': leaguePickArt,
  'higher-lower': higherLowerArt,
  'logic-grid': logicGridArt,
  'photo-memory': photoMemoryArt,
};

/* Games whose preview needs no sport vocabulary: the same art for every sport, all-sports games included. */
const SPORT_FREE = new Set(['logic-grid', 'photo-memory']);

/** The mini preview for a game in a sport. Unknown game or sport: an empty div. Sport-free games ignore the sport. */
export function gameArt(gameId, sportId) {
  if (!Object.hasOwn(BUILDERS, gameId)) return el('div');
  if (SPORT_FREE.has(gameId)) return BUILDERS[gameId]();
  if (!Object.hasOwn(SPORTS, sportId)) return el('div');
  return BUILDERS[gameId](SPORTS[sportId]);
}
