/* Logic-grid clues: entities (teams or Olympic editions), attribute sets, clue predicates and their en/fr/de text.
   Pure (no DOM). Every predicate is a constraint table (see solver.js); a candidate is only produced when it holds in
   the layout it was built from, so the text is always true for the generated solution. */

export const LETTERS = 'ABCDEFGHIJKLMNOP';
export const cellName = (c, cols) => `${LETTERS[Math.floor(c / cols)]}${(c % cols) + 1}`;

/* ---------- entities ---------- */

const CONTINENT = {
  eu: 'gr fr de se be nl gb ie it es pt ch at fi no dk pl cz hu ru ua ro bg hr si sk ee lv lt lu is tr yu'.split(' '),
  as: 'cn jp kr in th sg my id ph vn ir sa ae qa kz'.split(' '),
  af: 'za eg ma ng ke et dz'.split(' '),
  am: 'us ca mx br ar co cl pe ve cu pr'.split(' '),
  oc: 'au nz'.split(' '),
};
const CONTINENT_OF = Object.fromEntries(Object.entries(CONTINENT).flatMap(([c, list]) => list.map((cc) => [cc, c])));

/** Team (data/<sport>/teams.json) → entity. nick = the name players will use in clues. */
export function entityFromTeam(team) {
  return {
    id: team.id,
    name: team.name,
    nick: team.aliases?.[0] || team.name,
    city: team.city || null,
    country: team.country || null,
    group: team.group || null,
    division: team.division || null,
    league: team.league || null,
    founded: Number.isFinite(team.founded) ? team.founded : null,
    tags: team.tags || [],
  };
}

/** Club name as a player knows it: "Brentford F.C." → "Brentford", "AFC Bournemouth" → "Bournemouth". */
export const displayName = (name) => name
  .replace(/\s+(F\.C\.|FC|AFC|CF)$/i, '')
  .replace(/^(F\.C\.|FC|AFC|CF)\s+/i, '')
  .trim();

/** Olympic edition (data/olympics/editions.json) → entity. Tiles show "City year". */
export function entityFromEdition(e) {
  return {
    id: e.id,
    name: `${e.city} ${e.year}`,
    nick: `${e.city} ${e.year}`, // "Turin 2006": a bare city is ambiguous (Paris 1900 / 2024)
    city: e.city,
    country: e.country || null,
    group: CONTINENT_OF[e.country] || null,
    division: null,
    league: e.season || null,
    founded: Number.isFinite(e.year) ? e.year : null,
    tags: [],
  };
}

/** Nicks must be unique inside a grid: fall back to the full name on collisions. */
export function assignNicks(ents) {
  const count = (list) => list.reduce((m, e) => m.set(e.nick, (m.get(e.nick) || 0) + 1), new Map());
  let c = count(ents);
  for (const e of ents) if (c.get(e.nick) > 1) e.nick = e.name;
  c = count(ents);
  for (const e of ents) if (c.get(e.nick) > 1) e.nick = `${e.name} (${e.id})`;
  return ents;
}

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** rank[t] = position of team t in alphabetical order of its nick. */
export function nickRanks(ents) {
  const order = ents.map((_, i) => i).sort((a, b) => (norm(ents[a].nick) < norm(ents[b].nick) ? -1 : 1));
  const rank = new Array(ents.length);
  order.forEach((t, i) => { rank[t] = i; });
  return rank;
}

/* ---------- phrases (en / fr / de) ---------- */

const SUB = {
  'gb-eng': { en: 'England', fr: 'Angleterre', de: 'England' },
  'gb-sct': { en: 'Scotland', fr: 'Écosse', de: 'Schottland' },
  'gb-wls': { en: 'Wales', fr: 'Pays de Galles', de: 'Wales' },
  'gb-nir': { en: 'Northern Ireland', fr: 'Irlande du Nord', de: 'Nordirland' },
};
function regionName(code, lang) {
  if (SUB[code]) return SUB[code][lang];
  try { return new Intl.DisplayNames([lang], { type: 'region' }).of(code.toUpperCase()) ?? code.toUpperCase(); }
  catch { return code.toUpperCase(); }
}
/** French preposition for a country name: d'Espagne, de France, du Portugal. */
function frFrom(name) {
  if (/^[AEIOUÉÈÂÊÎÔÛ]/i.test(name)) return `d'${name}`;
  if (/e$/i.test(name)) return `de ${name}`;
  return `du ${name}`;
}
function countryPhrase(code) {
  const n = { en: regionName(code, 'en'), fr: regionName(code, 'fr'), de: regionName(code, 'de') };
  return { en: `from ${n.en}`, fr: frFrom(n.fr), de: `aus ${n.de}` };
}

const CONF = {
  east: { en: 'from the East', fr: "de l'Est", de: 'aus dem Osten' },
  west: { en: 'from the West', fr: "de l'Ouest", de: 'aus dem Westen' },
  eu: { en: 'from Europe', fr: "d'Europe", de: 'aus Europa' },
  as: { en: 'from Asia', fr: "d'Asie", de: 'aus Asien' },
  af: { en: 'from Africa', fr: "d'Afrique", de: 'aus Afrika' },
  am: { en: 'from the Americas', fr: 'des Amériques', de: 'aus Amerika' },
  oc: { en: 'from Oceania', fr: "d'Océanie", de: 'aus Ozeanien' },
};
const DIVISION = {
  pacific: ['Pacific', 'Pacifique', 'Pacific'],
  atlantic: ['Atlantic', 'Atlantique', 'Atlantic'],
  central: ['Central', 'Centrale', 'Central'],
  southeast: ['Southeast', 'Sud-Est', 'Southeast'],
  southwest: ['Southwest', 'Sud-Ouest', 'Southwest'],
  northwest: ['Northwest', 'Nord-Ouest', 'Northwest'],
};
const divisionPhrase = (v) => {
  const d = DIVISION[v];
  return d ? { en: `in the ${d[0]} division`, fr: `de la division ${d[1]}`, de: `der ${d[2]}-Division` } : null;
};
const SEASON = {
  summer: { en: 'with Summer Games', fr: "ayant accueilli les Jeux d'été", de: 'mit Sommerspielen' },
  winter: { en: 'with Winter Games', fr: "ayant accueilli les Jeux d'hiver", de: 'mit Winterspielen' },
};
const FOOTBALL_LEAGUES = new Set(['eng', 'esp', 'ita', 'ger', 'fra', 'other', 'nba']);
function leaguePhrase(v) {
  if (SEASON[v]) return SEASON[v];
  if (FOOTBALL_LEAGUES.has(v) || !/^[a-z0-9]{2,5}$/.test(v)) return null;
  const U = v.toUpperCase();
  return { en: `from the ${U}`, fr: `de la ${U}`, de: `aus der ${U}` };
}
/* Tags used as set attributes. Phrases are complete noun modifiers ("based in Texas"). Unknown tags are ignored. */
const STATE_TAGS = {
  california: ['California', 'en Californie', 'Kalifornien'],
  texas: ['Texas', 'au Texas', 'Texas'],
  florida: ['Florida', 'en Floride', 'Florida'],
  georgia: ['Georgia', 'en Géorgie', 'Georgia'],
  'new-york': ['New York', "dans l'État de New York", 'New York'],
  massachusetts: ['Massachusetts', 'au Massachusetts', 'Massachusetts'],
  illinois: ['Illinois', 'en Illinois', 'Illinois'],
  ohio: ['Ohio', "dans l'Ohio", 'Ohio'],
  'north-carolina': ['North Carolina', 'en Caroline du Nord', 'North Carolina'],
  colorado: ['Colorado', 'au Colorado', 'Colorado'],
  michigan: ['Michigan', 'au Michigan', 'Michigan'],
  indiana: ['Indiana', 'en Indiana', 'Indiana'],
  tennessee: ['Tennessee', 'au Tennessee', 'Tennessee'],
  wisconsin: ['Wisconsin', 'au Wisconsin', 'Wisconsin'],
  minnesota: ['Minnesota', 'au Minnesota', 'Minnesota'],
  louisiana: ['Louisiana', 'en Louisiane', 'Louisiana'],
  oklahoma: ['Oklahoma', "en Oklahoma", 'Oklahoma'],
  pennsylvania: ['Pennsylvania', 'en Pennsylvanie', 'Pennsylvania'],
  arizona: ['Arizona', "en Arizona", 'Arizona'],
  oregon: ['Oregon', 'en Oregon', 'Oregon'],
  utah: ['Utah', "dans l'Utah", 'Utah'],
  maryland: ['Maryland', 'au Maryland', 'Maryland'],
  'rhode-island': ['Rhode Island', 'à Rhode Island', 'Rhode Island'],
  missouri: ['Missouri', 'au Missouri', 'Missouri'],
  iowa: ['Iowa', "en Iowa", 'Iowa'],
};
const TAGS = {
  ...Object.fromEntries(Object.entries(STATE_TAGS).map(([tag, [n, fr, de]]) => [tag, {
    en: `based in ${n}`, fr: `basées ${fr}`, de: `mit Sitz in ${de}`,
  }])),
  'capital-city': { en: 'based in a capital city', fr: 'basées dans une capitale', de: 'mit Sitz in einer Hauptstadt' },
  'mascot-animal': { en: 'with an animal mascot', fr: 'à mascotte animale', de: 'mit einem Tiermaskottchen' },
  'mascot-person': { en: 'with a person as mascot', fr: 'à mascotte humaine', de: 'mit einem Menschen-Maskottchen' },
  'mascot-object': { en: 'with an object as mascot', fr: 'à mascotte objet', de: 'mit einem Gegenstands-Maskottchen' },
  'mascot-nature': { en: 'with a nature mascot', fr: 'à mascotte naturelle', de: 'mit einem Naturmaskottchen' },
};
const WORD = {
  row: { en: 'row', fr: 'rangée', de: 'Reihe' },
  col: { en: 'column', fr: 'colonne', de: 'Spalte' },
};

/** Line label: {line:'row'|'col', i} → "row C" / "la rangée C" / "Reihe C" (and the column equivalents). */
function lineText(a, l) {
  if (a.line === 'row') {
    const L = LETTERS[a.i];
    return { en: `row ${L}`, fr: `la rangée ${L}`, de: `Reihe ${L}` }[l];
  }
  const k = a.i + 1;
  return { en: `column ${k}`, fr: `la colonne ${k}`, de: `Spalte ${k}` }[l];
}
const resolve = (a, l) => {
  if (a && typeof a === 'object') return 'line' in a ? lineText(a, l) : a[l];
  return a;
};

/* One template per clue kind and language. Arguments are plain strings, per-language objects or line specs. */
const T = {
  at: { en: (x, c) => `${x} is in ${c}`, fr: (x, c) => `${x} est en ${c}`, de: (x, c) => `${x} steht auf ${c}` },
  notAt: { en: (x, c) => `${x} is not in ${c}`, fr: (x, c) => `${x} n'est pas en ${c}`, de: (x, c) => `${x} steht nicht auf ${c}` },
  lineOf: { en: (x, ln) => `${x} is in ${ln}`, fr: (x, ln) => `${x} est dans ${ln}`, de: (x, ln) => `${x} steht in ${ln}` },
  corner: { en: (x) => `${x} is in a corner`, fr: (x) => `${x} est dans un coin`, de: (x) => `${x} steht in einer Ecke` },
  touch: {
    en: (x, y, o) => `${x} is touching ${y}${o ? ` ${o}` : ''}`,
    fr: (x, y, o) => `${x} touche ${y}${o ? ` ${o}` : ''}`,
    de: (x, y, o) => `${x} grenzt ${o ? `${o} ` : ''}an ${y}`,
  },
  above: { en: (x, y) => `${x} is above ${y}`, fr: (x, y) => `${x} est au-dessus de ${y}`, de: (x, y) => `${x} steht über ${y}` },
  sameLine: {
    en: (x, y, w) => `${x} and ${y} are in the same ${w}`,
    fr: (x, y, w) => `${x} et ${y} sont dans la même ${w}`,
    de: (x, y, w) => `${x} und ${y} stehen in derselben ${w}`,
  },
  alpha: {
    en: (r) => `Row ${r} is in alphabetical order`,
    fr: (r) => `La rangée ${r} est classée par ordre alphabétique`,
    de: (r) => `Reihe ${r} ist alphabetisch sortiert`,
  },
  setIn: {
    en: (p, ln) => `All teams ${p} are in ${ln}`,
    fr: (p, ln) => `Toutes les équipes ${p} sont dans ${ln}`,
    de: (p, ln) => `Alle Teams ${p} stehen in ${ln}`,
  },
  setNo: {
    en: (p, ln) => `No team ${p} is in ${ln}`,
    fr: (p, ln) => `Aucune équipe ${p} n'est dans ${ln}`,
    de: (p, ln) => `Kein Team ${p} steht in ${ln}`,
  },
  setSame: {
    en: (p, w) => `All teams ${p} share the same ${w}`,
    fr: (p, w) => `Toutes les équipes ${p} sont dans la même ${w}`,
    de: (p, w) => `Alle Teams ${p} stehen in derselben ${w}`,
  },
  pIn: {
    en: (n, ln) => `All of ${n}'s teams are in ${ln}`,
    fr: (n, ln) => `Toutes les équipes de ${n} sont dans ${ln}`,
    de: (n, ln) => `Alle Teams von ${n} stehen in ${ln}`,
  },
  pNo: {
    en: (n, ln) => `None of ${n}'s teams is in ${ln}`,
    fr: (n, ln) => `Aucune équipe de ${n} n'est dans ${ln}`,
    de: (n, ln) => `Keins der Teams von ${n} steht in ${ln}`,
  },
  pSame: {
    en: (n, w) => `All of ${n}'s teams share the same ${w}`,
    fr: (n, w) => `Toutes les équipes de ${n} sont dans la même ${w}`,
    de: (n, w) => `Alle Teams von ${n} stehen in derselben ${w}`,
  },
};

/** text('setIn', phrase, lineSpec) → { en, fr, de } */
export function text(name, ...args) {
  const f = (l) => T[name][l](...args.map((a) => resolve(a, l)));
  return { en: f('en'), fr: f('fr'), de: f('de') };
}

/* ---------- attribute sets ---------- */

/**
 * Sets of entities that a clue can talk about ("all teams from the East…"). Only sets with 2 ≤ size ≤ max(rows, cols)
 * and a proper subset of the grid are kept. Player sets: all of a player's teams are in the grid.
 */
export function buildSets(ents, players, rows, cols) {
  const N = ents.length;
  const max = Math.max(rows, cols);
  const sets = [];
  const push = (kind, key, members, phr, extra = {}) => {
    if (members.length >= 2 && members.length < N && members.length <= max) sets.push({ kind, key, members, phr, ...extra });
  };
  const groupBy = (fn) => {
    const m = new Map();
    ents.forEach((e, i) => {
      const v = fn(e);
      if (v == null || v === '') return;
      if (!m.has(v)) m.set(v, []);
      m.get(v).push(i);
    });
    return m;
  };
  for (const [v, mem] of groupBy((e) => e.group)) if (CONF[v]) push('attr', `group:${v}`, mem, CONF[v]);
  for (const [v, mem] of groupBy((e) => e.division)) { const p = divisionPhrase(v); if (p) push('attr', `division:${v}`, mem, p); }
  for (const [v, mem] of groupBy((e) => e.league)) { const p = leaguePhrase(v); if (p) push('attr', `league:${v}`, mem, p); }
  for (const [v, mem] of groupBy((e) => e.country)) push('attr', `country:${v}`, mem, countryPhrase(v));
  for (const [v, mem] of groupBy((e) => e.city)) {
    push('attr', `city:${v}`, mem, { en: `based in ${v}`, fr: `basées à ${v}`, de: `mit Sitz in ${v}` });
  }
  for (const tag of Object.keys(TAGS)) {
    const mem = ents.flatMap((e, i) => (e.tags.includes(tag) ? [i] : []));
    push('attr', `tag:${tag}`, mem, TAGS[tag]);
  }
  const years = ents.map((e) => e.founded).filter(Number.isFinite).sort((a, b) => a - b);
  if (years.length >= 4) {
    const med = years[Math.floor(years.length / 2)];
    const before = ents.flatMap((e, i) => (Number.isFinite(e.founded) && e.founded < med ? [i] : []));
    const from = ents.flatMap((e, i) => (Number.isFinite(e.founded) && e.founded >= med ? [i] : []));
    push('attr', `founded<${med}`, before, { en: `founded before ${med}`, fr: `fondées avant ${med}`, de: `vor ${med} gegründet` });
    push('attr', `founded>=${med}`, from, { en: `founded in ${med} or later`, fr: `fondées en ${med} ou après`, de: `ab ${med} gegründet` });
  }
  for (const [v, mem] of groupBy((e) => e.nick[0].toUpperCase())) {
    push('attr', `initial:${v}`, mem, { en: `whose name starts with ${v}`, fr: `dont le nom commence par ${v}`, de: `deren Name mit ${v} beginnt` });
  }
  const idx = new Map(ents.map((e, i) => [e.id, i]));
  for (const p of players) {
    const ids = [...new Set((p.stints || []).map((s) => s.teamId))];
    if (ids.length < 2 || ids.some((id) => !idx.has(id))) continue;
    push('player', `player:${p.id}`, ids.map((id) => idx.get(id)), null, { name: p.name });
  }
  return sets;
}

/* ---------- candidate clues ---------- */

const adjacent = (ca, cb, cols, orient) => {
  const ra = Math.floor(ca / cols), ka = ca % cols, rb = Math.floor(cb / cols), kb = cb % cols;
  const dr = Math.abs(ra - rb), dk = Math.abs(ka - kb);
  if (dr + dk !== 1) return false;
  if (orient === 'v') return dr === 1;
  if (orient === 'h') return dk === 1;
  return true;
};

/** Lazy constraint: teams in row R (taken in alphabetical order) must read left to right in that order. */
function alphaConstraint(R, rank, cols, N) {
  const order = Array.from({ length: N }, (_, t) => t).sort((a, b) => rank[a] - rank[b]);
  return {
    type: 'lazy',
    teams: order,
    check(assign) {
      let last = -1;
      for (const t of order) {
        const c = assign[t];
        if (c >= 0 && Math.floor(c / cols) === R) {
          const k = c % cols;
          if (k <= last) return false;
          last = k;
        }
      }
      return true;
    },
  };
}

/**
 * All true candidate clues for a layout. cellOf[t] = cell of team t.
 * Team-level candidates have a subject (the tile carrying the clue) and never mention it;
 * set-level candidates have subject -1 (the generator picks one).
 */
export function makeCandidates({ rows, cols, ents, sets, cellOf, rng }) {
  const N = rows * cols;
  const rank = nickRanks(ents);
  const rowOf = (t) => Math.floor(cellOf[t] / cols);
  const colOf = (t) => cellOf[t] % cols;
  const nick = (t) => ents[t].nick;
  const cellStr = (c) => cellName(c, cols);
  const rc = (c) => [Math.floor(c / cols), c % cols];
  const isCorner = (c) => { const [r, k] = rc(c); return (r === 0 || r === rows - 1) && (k === 0 || k === cols - 1); };
  const un = (t, pred) => {
    const allow = new Uint8Array(N);
    for (let c = 0; c < N; c++) allow[c] = pred(c) ? 1 : 0;
    return { type: 'un', t, allow };
  };
  const bin = (a, b, pred) => {
    const tab = new Uint8Array(N * N);
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) tab[x * N + y] = pred(x, y) ? 1 : 0;
    return { type: 'bin', a, b, tab };
  };
  const holds = (k) => {
    if (k.type === 'un') return !!k.allow[cellOf[k.t]];
    if (k.type === 'bin') return !!k.tab[cellOf[k.a] * N + cellOf[k.b]];
    return k.check(cellOf);
  };
  const out = [];
  const seen = new Set();
  // line: { row: R } or { col: K } when the clue says "in the same row/column": its highlight is the whole line
  const add = (kind, subj, cons, txt, key, line = null) => {
    if (seen.has(key) || !cons.every(holds)) return;
    seen.add(key);
    const lineCells = line && ('row' in line
      ? range(cols).map((k) => line.row * cols + k)
      : range(rows).map((r) => r * cols + line.col));
    out.push({ kind, subj, cons, text: txt, key, ...(lineCells ? { lineCells } : {}) });
  };
  const range = (n) => Array.from({ length: n }, (_, i) => i);

  // every relational kind, for every subject and partner (only true ones survive `add`)
  for (let x = 0; x < N; x++) {
    const [r0, k0] = rc(cellOf[x]);
    for (let y = 0; y < N; y++) {
      if (y === x) continue;
      const [ry, ky] = rc(cellOf[y]);
      add('at', x, [un(y, (c) => c === cellOf[y])], text('at', nick(y), cellStr(cellOf[y])), `at:${x}:${y}`);
      for (const c of [Math.floor(rng() * N), Math.floor(rng() * N)]) {
        if (c !== cellOf[y]) add('notAt', x, [un(y, (cc) => cc !== c)], text('notAt', nick(y), cellStr(c)), `notAt:${x}:${y}:${c}`);
      }
      add('lineOf', x, [un(y, (c) => rc(c)[0] === ry)], text('lineOf', nick(y), { line: 'row', i: ry }), `lineOf:${x}:${y}:r`);
      add('lineOf', x, [un(y, (c) => rc(c)[1] === ky)], text('lineOf', nick(y), { line: 'col', i: ky }), `lineOf:${x}:${y}:c`);
      if (isCorner(cellOf[y])) add('corner', x, [un(y, isCorner)], text('corner', nick(y)), `corner:${x}:${y}`);
      if (adjacent(cellOf[x], cellOf[y], cols, null)) {
        const orient = ry === r0 ? 'h' : 'v';
        const word = orient === 'v'
          ? { en: 'vertically', fr: 'verticalement', de: 'vertikal' }
          : { en: 'horizontally', fr: 'horizontalement', de: 'horizontal' };
        add('touch', x, [bin(x, y, (a, b) => adjacent(a, b, cols, orient))], text('touch', nick(x), nick(y), word), `touch:${x}:${y}:${orient}`);
        add('touch', x, [bin(x, y, (a, b) => adjacent(a, b, cols, null))], text('touch', nick(x), nick(y), null), `touch:${x}:${y}:any`);
      }
      if (ry !== r0) {
        if (r0 < ry) add('above', x, [bin(x, y, (a, b) => rc(a)[0] < rc(b)[0])], text('above', nick(x), nick(y)), `above:${x}:${y}`);
        else add('above', x, [bin(y, x, (a, b) => rc(a)[0] < rc(b)[0])], text('above', nick(y), nick(x)), `above:${x}:${y}`);
      } else {
        add('sameLine', x, [bin(x, y, (a, b) => rc(a)[0] === rc(b)[0])], text('sameLine', nick(x), nick(y), WORD.row), `same:${x}:${y}:row`, { row: r0 });
      }
      if (ky === k0) add('sameLine', x, [bin(x, y, (a, b) => rc(a)[1] === rc(b)[1])], text('sameLine', nick(x), nick(y), WORD.col), `same:${x}:${y}:col`, { col: k0 });
    }
    for (let R = 0; R < rows; R++) add('alpha', x, [alphaConstraint(R, rank, cols, N)], text('alpha', LETTERS[R]), `alpha:${x}:${R}`);
  }

  const lines = [];
  for (let r = 0; r < rows; r++) lines.push({ spec: { line: 'row', i: r }, in: (c) => rc(c)[0] === r, id: `r${r}` });
  for (let k = 0; k < cols; k++) lines.push({ spec: { line: 'col', i: k }, in: (c) => rc(c)[1] === k, id: `c${k}` });
  for (const S of sets) {
    const mem = S.members;
    const who = (kind) => (S.kind === 'player'
      ? { pIn: 'pIn', pNo: 'pNo', pSame: 'pSame' }[kind]
      : { pIn: 'setIn', pNo: 'setNo', pSame: 'setSame' }[kind]);
    const subj = (kind) => (S.kind === 'player' ? S.name : S.phr);
    for (const L of lines) {
      if (mem.every((m) => L.in(cellOf[m]))) {
        add('setIn', -1, mem.map((m) => un(m, L.in)), text(who('pIn'), subj('pIn'), L.spec), `${S.key}:in:${L.id}`);
      } else if (S.kind === 'attr' && !mem.some((m) => L.in(cellOf[m]))) {
        add('setNo', -1, mem.map((m) => un(m, (c) => !L.in(c))), text(who('pNo'), subj('pNo'), L.spec), `${S.key}:no:${L.id}`);
      }
    }
    if (mem.every((m) => rowOf(m) === rowOf(mem[0]))) {
      const cons = [];
      for (let i = 0; i < mem.length; i++) for (let j = i + 1; j < mem.length; j++) {
        cons.push(bin(mem[i], mem[j], (a, b) => rc(a)[0] === rc(b)[0]));
      }
      add('setSame', -1, cons, text(who('pSame'), subj('pSame'), WORD.row), `${S.key}:same:row`, { row: rowOf(mem[0]) });
    }
    if (mem.every((m) => colOf(m) === colOf(mem[0]))) {
      const cons = [];
      for (let i = 0; i < mem.length; i++) for (let j = i + 1; j < mem.length; j++) {
        cons.push(bin(mem[i], mem[j], (a, b) => rc(a)[1] === rc(b)[1]));
      }
      add('setSame', -1, cons, text(who('pSame'), subj('pSame'), WORD.col), `${S.key}:same:col`, { col: colOf(mem[0]) });
    }
  }
  return out;
}
