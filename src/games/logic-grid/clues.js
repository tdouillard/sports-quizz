/* Logic-grid clues: entities (teams or Olympic editions), attribute sets, clue predicates and their en/fr/de text.
   Pure (no DOM). Every predicate is a constraint table (see solver.js); a candidate is only produced when it holds in
   the layout it was built from, so the text is always true for the generated solution.
   Each candidate names the cells it talks about (`marks`: highlighted) and the cells of the teams it constrains
   (`refs`: the hint is validated once they are all found). */

export const LETTERS = 'ABCDEFGHIJKLMNOP';
export const cellName = (c, cols) => `${LETTERS[Math.floor(c / cols)]}${(c % cols) + 1}`;
const range = (n) => Array.from({ length: n }, (_, i) => i);

/* ---------- entities ---------- */

const CONTINENT = {
  eu: 'gr fr de se be nl gb ie it es pt ch at fi no dk pl cz hu ru ua ro bg hr si sk ee lv lt lu is tr yu'.split(' '),
  as: 'cn jp kr in th sg my id ph vn ir sa ae qa kz'.split(' '),
  af: 'za eg ma ng ke et dz'.split(' '),
  am: 'us ca mx br ar co cl pe ve cu pr'.split(' '),
  oc: 'au nz'.split(' '),
};
const CONTINENT_OF = Object.fromEntries(Object.entries(CONTINENT).flatMap(([c, list]) => list.map((cc) => [cc, c])));
/** Country code → continent code (eu, as, af, am, oc) or null. */
export const continentOf = (country) => CONTINENT_OF[country] ?? null;

/** Colour family of a hex colour: 'black', 'silver' (greys and whites) or a hue name. null when there is no colour. */
export function colourFamily(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(typeof hex === 'string' ? hex : '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  if (l < 0.12) return 'black';
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (s < 0.18) return 'silver';
  let h;
  if (max === r) h = 60 * (((g - b) / d) % 6);
  else if (max === g) h = 60 * ((b - r) / d + 2);
  else h = 60 * ((r - g) / d + 4);
  if (h < 0) h += 360;
  if (h < 15 || h >= 330) return 'red';
  if (h < 45) return 'orange';
  if (h < 70) return 'yellow';
  if (h < 170) return 'green';
  if (h < 245) return 'blue';
  return 'purple';
}

/** Team (data/<sport>/teams.json) → entity. nick = the name players will use in clues. extra.titles = championships. */
export function entityFromTeam(team, extra = {}) {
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
    lat: Number.isFinite(team.lat) ? team.lat : null,
    lng: Number.isFinite(team.lng) ? team.lng : null,
    colour: colourFamily(team.colours?.[0]),
    titles: Number.isInteger(extra?.titles) ? extra.titles : null,
    relocated: Array.isArray(team.history) ? team.history.length > 0 : false,
    // "the Celtics" (an article before the nick) for NBA teams: set by the build script; the nick alone otherwise
    article: extra?.article === true,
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
    lat: Number.isFinite(e.lat) ? e.lat : null,
    lng: Number.isFinite(e.lng) ? e.lng : null,
    colour: null,
    titles: null,
    relocated: null,
    article: false,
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
  oklahoma: ['Oklahoma', 'en Oklahoma', 'Oklahoma'],
  pennsylvania: ['Pennsylvania', 'en Pennsylvanie', 'Pennsylvania'],
  arizona: ['Arizona', 'en Arizona', 'Arizona'],
  oregon: ['Oregon', 'en Oregon', 'Oregon'],
  utah: ['Utah', "dans l'Utah", 'Utah'],
  maryland: ['Maryland', 'au Maryland', 'Maryland'],
  'rhode-island': ['Rhode Island', 'à Rhode Island', 'Rhode Island'],
  missouri: ['Missouri', 'au Missouri', 'Missouri'],
  iowa: ['Iowa', 'en Iowa', 'Iowa'],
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
/* Main colour of the kit (colourFamily): "whose main colour is red" / "à dominante rouge". */
const COLOUR = {
  red: ['red', 'rouge', 'Rot'],
  orange: ['orange', 'orange', 'Orange'],
  yellow: ['yellow', 'jaune', 'Gelb'],
  green: ['green', 'verte', 'Grün'],
  blue: ['blue', 'bleue', 'Blau'],
  purple: ['purple', 'violette', 'Lila'],
  black: ['black', 'noire', 'Schwarz'],
  silver: ['silver', 'argentée', 'Silber'],
};
const colourPhrase = (v) => {
  const c = COLOUR[v];
  return c ? { en: `whose main colour is ${c[0]}`, fr: `à dominante ${c[1]}`, de: `mit der Hauptfarbe ${c[2]}` } : null;
};
const TITLES = {
  0: { en: 'that never won a title', fr: "n'ayant jamais été titrées", de: 'ohne Meistertitel' },
  1: { en: 'with at least one title', fr: 'ayant au moins un titre', de: 'mit mindestens einem Titel' },
  3: { en: 'with 3 titles or more', fr: 'ayant 3 titres ou plus', de: 'mit 3 oder mehr Titeln' },
  5: { en: 'with 5 titles or more', fr: 'ayant 5 titres ou plus', de: 'mit 5 oder mehr Titeln' },
};
const RELOCATED = {
  yes: { en: 'that have moved city', fr: 'ayant déménagé', de: 'die schon umgezogen sind' },
  no: { en: 'that never moved city', fr: "n'ayant jamais déménagé", de: 'die nie umgezogen sind' },
};
const MISSISSIPPI = {
  west: { en: 'based west of the Mississippi', fr: "basées à l'ouest du Mississippi", de: 'westlich des Mississippi' },
  east: { en: 'based east of the Mississippi', fr: "basées à l'est du Mississippi", de: 'östlich des Mississippi' },
};
const MISSISSIPPI_LNG = -90.2;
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
  // v: the verb for the subject in English ('is' / 'are'; French and German keep their form)
  lineOf: { en: (x, ln, v = 'is') => `${x} ${v} in ${ln}`, fr: (x, ln) => `${x} est dans ${ln}`, de: (x, ln) => `${x} steht in ${ln}` },
  corner: { en: (x, v = 'is') => `${x} ${v} in a corner`, fr: (x) => `${x} est dans un coin`, de: (x) => `${x} steht in einer Ecke` },
  above: { en: (x, y, v = 'is') => `${x} ${v} above ${y}`, fr: (x, y) => `${x} est au-dessus de ${y}`, de: (x, y) => `${x} steht über ${y}` },
  sameLine: {
    en: (x, y, w) => `${x} and ${y} are in the same ${w}`,
    fr: (x, y, w) => `${x} et ${y} sont dans la même ${w}`,
    de: (x, y, w) => `${x} und ${y} stehen in derselben ${w}`,
  },
  cellAttr: {
    en: (c, p) => `The team in ${c} is one of the teams ${p}`,
    fr: (c, p) => `L'équipe en ${c} fait partie des équipes ${p}`,
    de: (c, p) => `Das Team auf ${c} gehört zu den Teams ${p}`,
  },
  cellPlayer: {
    en: (n, c) => `${n} played for the team in ${c}`,
    fr: (n, c) => `${n} a joué pour l'équipe en ${c}`,
    de: (n, c) => `${n} spielte für das Team auf ${c}`,
  },
  // f: the neighbour phrase ("below the Celtics" / "sous les Celtics" / "unter Celtics"), per language
  nearAttr: {
    en: (f, p) => `The team ${f} is one of the teams ${p}`,
    fr: (f, p) => `L'équipe ${f} fait partie des équipes ${p}`,
    de: (f, p) => `Das Team ${f} gehört zu den Teams ${p}`,
  },
  nearPlayer: {
    en: (n, f) => `${n} played for the team ${f}`,
    fr: (n, f) => `${n} a joué pour l'équipe ${f}`,
    de: (n, f) => `${n} spielte für das Team ${f}`,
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
 * Sets of entities that a clue can talk about ("all teams from the East…", "the team in B3 is one of the teams…").
 * Every set has 2 ≤ size < N. `line` (size ≤ max(rows, cols)) says whether it may head a line clue ("All teams … are in
 * row B"). Player sets: members = their teams in the grid; `complete` = all their teams are in the grid, which is what
 * their line clues need.
 */
export function buildSets(ents, players, rows, cols) {
  const N = ents.length;
  const max = Math.max(rows, cols);
  const sets = [];
  const push = (kind, key, members, phr, extra = {}) => {
    if (members.length < 2 || members.length >= N) return;
    const { complete = true, ...rest } = extra;
    sets.push({ kind, key, members, phr, complete, line: complete && members.length <= max, ...rest });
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
  const where = (pred) => ents.flatMap((e, i) => (pred(e) ? [i] : []));
  for (const [v, mem] of groupBy((e) => e.group)) if (CONF[v]) push('attr', `group:${v}`, mem, CONF[v]);
  for (const [v, mem] of groupBy((e) => e.division)) { const p = divisionPhrase(v); if (p) push('attr', `division:${v}`, mem, p); }
  for (const [v, mem] of groupBy((e) => e.league)) { const p = leaguePhrase(v); if (p) push('attr', `league:${v}`, mem, p); }
  for (const [v, mem] of groupBy((e) => e.country)) push('attr', `country:${v}`, mem, countryPhrase(v));
  for (const [v, mem] of groupBy((e) => e.city)) {
    push('attr', `city:${v}`, mem, { en: `based in ${v}`, fr: `basées à ${v}`, de: `mit Sitz in ${v}` });
  }
  for (const tag of Object.keys(TAGS)) push('attr', `tag:${tag}`, where((e) => e.tags.includes(tag)), TAGS[tag]);
  for (const [v, mem] of groupBy((e) => e.colour)) { const p = colourPhrase(v); if (p) push('attr', `colour:${v}`, mem, p); }
  const years = ents.map((e) => e.founded).filter(Number.isFinite).sort((a, b) => a - b);
  if (years.length >= 4) {
    const med = years[Math.floor(years.length / 2)];
    push('attr', `founded<${med}`, where((e) => Number.isFinite(e.founded) && e.founded < med),
      { en: `founded before ${med}`, fr: `fondées avant ${med}`, de: `vor ${med} gegründet` });
    push('attr', `founded>=${med}`, where((e) => Number.isFinite(e.founded) && e.founded >= med),
      { en: `founded in ${med} or later`, fr: `fondées en ${med} ou après`, de: `ab ${med} gegründet` });
  }
  if (ents.every((e) => e.titles != null)) {
    for (const [n, phr] of Object.entries(TITLES)) {
      const k = Number(n);
      push('attr', `titles:${n}${k === 0 ? '' : '+'}`, where((e) => (k === 0 ? e.titles === 0 : e.titles >= k)), phr);
    }
  }
  if (ents.every((e) => typeof e.relocated === 'boolean')) {
    push('attr', 'relocated:yes', where((e) => e.relocated), RELOCATED.yes);
    push('attr', 'relocated:no', where((e) => !e.relocated), RELOCATED.no);
  }
  if (ents.every((e) => ['us', 'ca'].includes(e.country) && Number.isFinite(e.lng))) {
    push('attr', 'region:west-miss', where((e) => e.lng < MISSISSIPPI_LNG), MISSISSIPPI.west);
    push('attr', 'region:east-miss', where((e) => e.lng >= MISSISSIPPI_LNG), MISSISSIPPI.east);
  }
  for (const [v, mem] of groupBy((e) => e.nick[0].toUpperCase())) {
    push('attr', `initial:${v}`, mem, { en: `whose name starts with ${v}`, fr: `dont le nom commence par ${v}`, de: `deren Name mit ${v} beginnt` });
  }
  const idx = new Map(ents.map((e, i) => [e.id, i]));
  for (const p of players) {
    const all = [...new Set((p.stints || []).map((s) => s.teamId))];
    const inGrid = all.filter((id) => idx.has(id));
    if (inGrid.length < 2) continue;
    push('player', `player:${p.id}`, inGrid.map((id) => idx.get(id)), null, { name: p.name, complete: inGrid.length === all.length });
  }
  return sets;
}

/* ---------- candidate clues ---------- */

/**
 * All true candidate clues for a layout. cellOf[t] = cell of team t.
 * Team-level candidates have a subject (the tile carrying the clue) and never mention it; set-level and superlative
 * candidates have subject -1 (the generator picks one). Each candidate: { kind, subj, cons, text, key, set, refs, marks }
 *  refs  = cells of the teams it constrains (validation: the hint is used up once they are all found),
 *  marks = cells the text names (highlighted): a line, a corner, the named cell.
 */
export function makeCandidates({ rows, cols, ents, sets, cellOf }) {
  const N = rows * cols;
  const teamAt = new Array(N);
  cellOf.forEach((c, t) => { teamAt[c] = t; });
  const rowOf = (t) => Math.floor(cellOf[t] / cols);
  const colOf = (t) => cellOf[t] % cols;
  const rc = (c) => [Math.floor(c / cols), c % cols];
  const isCorner = (c) => { const [r, k] = rc(c); return (r === 0 || r === rows - 1) && (k === 0 || k === cols - 1); };
  const cornerCells = range(N).filter(isCorner);
  const lineCells = (spec) => (spec.line === 'row'
    ? range(cols).map((k) => spec.i * cols + k)
    : range(rows).map((r) => r * cols + spec.i));
  const nick = (t) => ents[t].nick;
  // NBA teams take an article ("The Heat", "the Thunder"); the other sports use the nick alone. fr/de keep the nick.
  const subjName = (t) => (ents[t].article ? { en: `The ${nick(t)}`, fr: nick(t), de: nick(t) } : nick(t));
  const objName = (t) => (ents[t].article ? { en: `the ${nick(t)}`, fr: nick(t), de: nick(t) } : nick(t));
  const verbOf = (t) => (ents[t].article && /s$/.test(nick(t)) ? 'are' : 'is');
  // "below the Celtics" / "sous les Celtics" / "unter Celtics" (fr elides "de" before a vowel: "au-dessus d'Everton")
  const nearPhrase = (D, t) => {
    const n = nick(t);
    const art = ents[t].article;
    const fr = art
      ? `${D.fr.art} ${n}`
      : (D.fr.plain.endsWith(' de') && /^[AEIOUÉÈÊÂÎÔÛ]/i.test(n) ? `${D.fr.plain.slice(0, -3)} d'${n}` : `${D.fr.plain} ${n}`);
    return { en: `${D.en} ${art ? 'the ' : ''}${n}`, fr, de: `${D.de} ${n}` };
  };
  const cellStr = (c) => cellName(c, cols);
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
    return !!k.tab[cellOf[k.a] * N + cellOf[k.b]];
  };
  const out = [];
  const seen = new Set();
  // player: the clue is about a player's career (balanced in generate.js)
  const add = (kind, subj, cons, txt, key, { refs, marks = [], set = null, player = false } = {}) => {
    if (seen.has(key) || !cons.every(holds)) return;
    seen.add(key);
    const teamCells = [...new Set(cons.flatMap((k) => (k.type === 'un' ? [cellOf[k.t]] : [cellOf[k.a], cellOf[k.b]])))]
      .sort((a, b) => a - b);
    out.push({ kind, subj, cons, text: txt, key, set, player, refs: refs ?? teamCells, marks: [...marks] });
  };

  // relational clues, for every subject and partner (only true ones survive `add`)
  for (let x = 0; x < N; x++) {
    const [r0, k0] = rc(cellOf[x]);
    for (let y = 0; y < N; y++) {
      if (y === x) continue;
      const [ry, ky] = rc(cellOf[y]);
      add('lineOf', x, [un(y, (c) => rc(c)[0] === ry)], text('lineOf', subjName(y), { line: 'row', i: ry }, verbOf(y)),
        `lineOf:${x}:${y}:r`, { refs: [cellOf[y]], marks: lineCells({ line: 'row', i: ry }) });
      add('lineOf', x, [un(y, (c) => rc(c)[1] === ky)], text('lineOf', subjName(y), { line: 'col', i: ky }, verbOf(y)),
        `lineOf:${x}:${y}:c`, { refs: [cellOf[y]], marks: lineCells({ line: 'col', i: ky }) });
      if (isCorner(cellOf[y])) {
        add('corner', x, [un(y, isCorner)], text('corner', subjName(y), verbOf(y)), `corner:${x}:${y}`,
          { refs: [cellOf[y]], marks: cornerCells });
      }
      if (ry !== r0) {
        if (r0 < ry) add('above', x, [bin(x, y, (a, b) => rc(a)[0] < rc(b)[0])], text('above', subjName(x), objName(y), verbOf(x)), `above:${x}:${y}`);
        else add('above', x, [bin(y, x, (a, b) => rc(a)[0] < rc(b)[0])], text('above', subjName(y), objName(x), verbOf(y)), `above:${x}:${y}`);
      } else {
        add('sameLine', x, [bin(x, y, (a, b) => rc(a)[0] === rc(b)[0])], text('sameLine', subjName(x), objName(y), WORD.row),
          `same:${x}:${y}:row`, { marks: lineCells({ line: 'row', i: r0 }) });
      }
      if (ky === k0) {
        add('sameLine', x, [bin(x, y, (a, b) => rc(a)[1] === rc(b)[1])], text('sameLine', subjName(x), objName(y), WORD.col),
          `same:${x}:${y}:col`, { marks: lineCells({ line: 'col', i: k0 }) });
      }
    }
  }

  // "the team in B3 is one of the teams …": any set (2 ≤ size < N) that holds the team of a cell
  for (let c = 0; c < N; c++) {
    const t = teamAt[c];
    for (const S of sets) {
      if (!S.members.includes(t)) continue;
      const cons = [];
      for (let u = 0; u < N; u++) if (!S.members.includes(u)) cons.push(un(u, (cc) => cc !== c));
      const txt = S.kind === 'player' ? text('cellPlayer', S.name, cellStr(c)) : text('cellAttr', cellStr(c), S.phr);
      add('cellAttr', -1, cons, txt, `cell:${S.key}:${c}`, { refs: [c], marks: [c], set: S.key, player: S.kind === 'player' });
    }
  }

  // "the team below the Celtics is one of the teams …": the neighbour of a team's cell, for a set; the subject is that team
  const NEAR = [
    { cell: (c) => (rc(c)[0] > 0 ? c - cols : -1), en: 'above', fr: { plain: 'au-dessus de', art: 'au-dessus des' }, de: 'über', key: 'up' },
    { cell: (c) => (rc(c)[0] < rows - 1 ? c + cols : -1), en: 'below', fr: { plain: 'sous', art: 'sous les' }, de: 'unter', key: 'down' },
    { cell: (c) => (rc(c)[1] > 0 ? c - 1 : -1), en: 'to the left of', fr: { plain: 'à gauche de', art: 'à gauche des' }, de: 'links von', key: 'left' },
    { cell: (c) => (rc(c)[1] < cols - 1 ? c + 1 : -1), en: 'to the right of', fr: { plain: 'à droite de', art: 'à droite des' }, de: 'rechts von', key: 'right' },
  ];
  for (let x = 0; x < N; x++) {
    for (const D of NEAR) {
      const n = D.cell(cellOf[x]);
      if (n < 0) continue;
      const t = teamAt[n];
      const frag = nearPhrase(D, x);
      for (const S of sets) {
        if (!S.members.includes(t)) continue;
        const cons = [];
        for (let u = 0; u < N; u++) if (!S.members.includes(u)) cons.push(un(u, (cc) => cc !== n));
        const pl = S.kind === 'player';
        const txt = pl ? text('nearPlayer', S.name, frag) : text('nearAttr', frag, S.phr);
        add('nearAttr', x, cons, txt, `near:${x}:${D.key}:${S.key}`, { refs: [n], marks: [n], set: S.key, player: pl });
      }
    }
  }

  // superlatives of the grid: only when the extreme value is held by one team (and every team has the value)
  const SUPER = [
    { key: 'oldest', val: (e) => e.founded, best: 'min', label: { en: 'The oldest team of the grid', fr: "L'équipe la plus ancienne de la grille", de: 'Das älteste Team im Gitter' } },
    { key: 'newest', val: (e) => e.founded, best: 'max', label: { en: 'The most recently founded team of the grid', fr: "L'équipe la plus récente de la grille", de: 'Das jüngste Team im Gitter' } },
    { key: 'titles', val: (e) => e.titles, best: 'max', label: { en: 'The team with the most titles in the grid', fr: "L'équipe la plus titrée de la grille", de: 'Das Team mit den meisten Titeln im Gitter' } },
    { key: 'north', val: (e) => e.lat, best: 'max', label: { en: 'The northernmost team of the grid', fr: "L'équipe la plus au nord de la grille", de: 'Das nördlichste Team im Gitter' } },
    { key: 'south', val: (e) => e.lat, best: 'min', label: { en: 'The southernmost team of the grid', fr: "L'équipe la plus au sud de la grille", de: 'Das südlichste Team im Gitter' } },
    { key: 'west', val: (e) => e.lng, best: 'min', label: { en: 'The westernmost team of the grid', fr: "L'équipe la plus à l'ouest de la grille", de: 'Das westlichste Team im Gitter' } },
    { key: 'east', val: (e) => e.lng, best: 'max', label: { en: 'The easternmost team of the grid', fr: "L'équipe la plus à l'est de la grille", de: 'Das östlichste Team im Gitter' } },
  ];
  for (const S of SUPER) {
    const vals = ents.map(S.val);
    if (!vals.every(Number.isFinite)) continue;
    const ext = S.best === 'min' ? Math.min(...vals) : Math.max(...vals);
    const winners = vals.flatMap((v, i) => (v === ext ? [i] : []));
    if (winners.length !== 1) continue;
    const t = winners[0];
    for (let r = 0; r < rows; r++) {
      const spec = { line: 'row', i: r };
      add('super', -1, [un(t, (c) => rc(c)[0] === r)], text('lineOf', S.label, spec), `super:${S.key}:r${r}`,
        { refs: [cellOf[t]], marks: lineCells(spec) });
    }
    for (let k = 0; k < cols; k++) {
      const spec = { line: 'col', i: k };
      add('super', -1, [un(t, (c) => rc(c)[1] === k)], text('lineOf', S.label, spec), `super:${S.key}:c${k}`,
        { refs: [cellOf[t]], marks: lineCells(spec) });
    }
    add('super', -1, [un(t, isCorner)], text('corner', S.label, 'is'), `super:${S.key}:corner`, { refs: [cellOf[t]], marks: cornerCells });
  }

  // set clues on lines: "All teams … are in row B", "No team … is in column 1", "All teams … share the same row"
  const lines = [];
  for (let r = 0; r < rows; r++) lines.push({ spec: { line: 'row', i: r }, in: (c) => rc(c)[0] === r, id: `r${r}` });
  for (let k = 0; k < cols; k++) lines.push({ spec: { line: 'col', i: k }, in: (c) => rc(c)[1] === k, id: `c${k}` });
  for (const S of sets) {
    if (!S.line) continue; // only sets that fit a line, and player sets whose teams are all in the grid
    const mem = S.members;
    const pl = S.kind === 'player'; // player sets: "All of X's teams…" (their text names the player)
    const sub = pl ? S.name : S.phr;
    const tpl = (attrName, playerName) => (pl ? playerName : attrName);
    for (const L of lines) {
      if (mem.every((m) => L.in(cellOf[m]))) {
        add('setIn', -1, mem.map((m) => un(m, L.in)), text(tpl('setIn', 'pIn'), sub, L.spec), `${S.key}:in:${L.id}`,
          { marks: lineCells(L.spec), set: S.key, player: pl });
      } else if (!mem.some((m) => L.in(cellOf[m]))) {
        add('setNo', -1, mem.map((m) => un(m, (c) => !L.in(c))), text(tpl('setNo', 'pNo'), sub, L.spec), `${S.key}:no:${L.id}`,
          { marks: lineCells(L.spec), set: S.key, player: pl });
      }
    }
    for (const isRow of [true, false]) {
      const along = (m) => (isRow ? rowOf(m) : colOf(m));
      if (!mem.every((m) => along(m) === along(mem[0]))) continue;
      const cons = [];
      for (let i = 0; i < mem.length; i++) for (let j = i + 1; j < mem.length; j++) {
        cons.push(isRow
          ? bin(mem[i], mem[j], (a, b) => rc(a)[0] === rc(b)[0])
          : bin(mem[i], mem[j], (a, b) => rc(a)[1] === rc(b)[1]));
      }
      const spec = { line: isRow ? 'row' : 'col', i: along(mem[0]) };
      add('setSame', -1, cons, text(tpl('setSame', 'pSame'), sub, WORD[spec.line === 'row' ? 'row' : 'col']),
        `${S.key}:same:${spec.line}`, { marks: lineCells(spec), set: S.key, player: pl });
    }
  }
  return out;
}
