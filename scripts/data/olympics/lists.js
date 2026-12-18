/* "Fill the list" datasets for the Olympics. Every row is derived from data fetched at build time:
   - host cities: Wikidata edition items (P276 location, P17 country);
   - champions and team winners: the parsed Wikipedia medallist lists (athletics, football);
   - top nation: the `gold_XXX = n` entries of each Summer Games' "Medals table" on Wikipedia (sorted by IOC rules);
   - most decorated: the same medallist lists, counted per athlete. */
import { wikitext } from './lib/http.js';
import { canonNoc } from './config.js';

const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv)$/i;
const minutesFor = (rows) => Math.max(3, Math.round(rows / 8));
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const surnameOf = (n) => n.split(/\s+/).filter((t) => !SUFFIX.test(t)).slice(-1)[0];

/** Accept list for people: the full name, plus the surname when no other row of the list shares it. */
function personAccept(names) {
  const count = {};
  for (const n of names) { const s = norm(surnameOf(n)); count[s] = (count[s] ?? 0) + 1; }
  return names.map((n) => {
    const s = surnameOf(n);
    return count[norm(s)] === 1 && s !== n ? [n, s] : [n];
  });
}

const L = (en, fr, de) => ({ en, fr, de });
const HDR = (en, fr, de) => ({ en, fr, de });

/** Medal-table entries of a Summer Games page, in printed (IOC) order: [{ code, gold }]. */
export async function topNationOf(year) {
  const wt = await wikitext(`${year} Summer Olympics medal table`);
  if (!wt) return null;
  const entries = [...wt.matchAll(/^\s*\|\s*gold_([A-Z]{3})\s*=\s*(\d+)/gm)].map((m) => ({ code: m[1], gold: +m[2] }));
  return entries.length ? entries : null;
}

export async function buildLists({ editions, honourRows, teams, qidOf, facts, athletes }) {
  const lists = [];
  const teamName = (code, year) => teams.get(canonNoc(code, year))?.name ?? code;
  const teamAccept = (code, year) => {
    const t = teams.get(canonNoc(code, year));
    return t ? [t.name, ...t.aliases.slice(0, 3)] : [code];
  };
  const nameOf = (title) => facts.get(qidOf.get(title))?.name ?? null;

  /* 1–2. Host cities (Wikidata editions) */
  for (const season of ['summer', 'winter']) {
    const eds = editions.filter((e) => e.season === season && e.city).sort((a, b) => a.year - b.year);
    const rows = eds.map((e) => {
      const HISTORIC = { su: 'Soviet Union', yu: 'Yugoslavia' }; // states that no longer exist as teams
      const country = HISTORIC[e.country] ?? [...teams.values()].find((t) => t.country === e.country && t.active)?.name ?? (e.country ?? '').toUpperCase();
      return { cells: [String(e.year), e.city, country], accept: [e.city] };
    });
    lists.push({
      id: `oly-${season}-host-cities`,
      title: season === 'summer'
        ? L('Summer Olympic host cities', 'Villes hôtes des Jeux olympiques d’été', 'Austragungsorte der Olympischen Sommerspiele')
        : L('Winter Olympic host cities', 'Villes hôtes des Jeux olympiques d’hiver', 'Austragungsorte der Olympischen Winterspiele'),
      headers: { en: ['Year', 'City', 'Country'], fr: ['Année', 'Ville', 'Pays'], de: ['Jahr', 'Stadt', 'Land'] },
      answerCol: 1,
      minutes: minutesFor(rows.length),
      rows,
    });
  }

  /* 3–6. Olympic champions in the two sprints and the two marathons */
  const champions = (eventKey, id, title) => {
    const won = honourRows
      .filter((h) => h.kind === 'gold' && norm(h.event) === eventKey)
      .sort((a, b) => a.year - b.year);
    const names = won.map((h) => nameOf(h.title) ?? h.display);
    const acc = personAccept(names);
    const rows = won.map((h, i) => ({ cells: [String(h.year), names[i], teamName(h.noc, h.year)], accept: acc[i] }));
    lists.push({
      id, title,
      headers: HDR(['Games', 'Winner', 'Country'], ['Jeux', 'Vainqueur', 'Pays'], ['Spiele', 'Sieger', 'Land']),
      answerCol: 1, minutes: minutesFor(rows.length), rows,
    });
  };
  champions("men's 100 metres", 'oly-men-100m-champions',
    L('Men’s 100 metres Olympic champions', 'Champions olympiques du 100 m masculin', 'Olympiasieger 100 m der Männer'));
  champions("women's 100 metres", 'oly-women-100m-champions',
    L('Women’s 100 metres Olympic champions', 'Championnes olympiques du 100 m féminin', 'Olympiasiegerinnen 100 m der Frauen'));
  champions("men's marathon", 'oly-men-marathon-champions',
    L('Men’s marathon Olympic champions', 'Champions olympiques du marathon masculin', 'Olympiasieger im Marathon der Männer'));
  champions("women's marathon", 'oly-women-marathon-champions',
    L('Women’s marathon Olympic champions', 'Championnes olympiques du marathon féminin', 'Olympiasiegerinnen im Marathon der Frauen'));

  /* 7. Football tournament winners (squads on the football page give the gold NOC) */
  for (const [key, id, title] of [
    ["men's tournament", 'oly-football-men-winners', L('Men’s football Olympic champions', 'Champions olympiques de football masculin', 'Olympiasieger im Fußball der Männer')],
    ["women's tournament", 'oly-football-women-winners', L('Women’s football Olympic champions', 'Championnes olympiques de football féminin', 'Olympiasiegerinnen im Fußball der Frauen')],
  ]) {
    const winners = new Map();
    for (const h of honourRows) {
      if (h.sport !== 'football' || h.kind !== 'gold' || norm(h.event) !== key) continue;
      if (!winners.has(h.year)) winners.set(h.year, { year: h.year, noc: h.noc });
    }
    const rows = [...winners.values()].sort((a, b) => a.year - b.year).map((w) => ({
      cells: [String(w.year), teamName(w.noc, w.year)],
      accept: teamAccept(w.noc, w.year),
    }));
    if (rows.length) lists.push({
      id, title,
      headers: HDR(['Year', 'Champion'], ['Année', 'Champion'], ['Jahr', 'Sieger']),
      answerCol: 1, minutes: minutesFor(rows.length), rows,
    });
  }

  /* 8. Top nation at each Summer Games (Wikipedia medal tables) */
  const summer = editions.filter((e) => e.season === 'summer').sort((a, b) => a.year - b.year);
  const topRows = [];
  for (const e of summer) {
    const entries = await topNationOf(e.year);
    if (!entries) { console.warn(`[olympics] no medal table for ${e.year}`); continue; }
    const top = entries[0];
    topRows.push({
      cells: [String(e.year), e.city ?? '', teamName(top.code, e.year)],
      accept: teamAccept(top.code, e.year),
    });
  }
  if (topRows.length) lists.push({
    id: 'oly-summer-top-nation',
    title: L('Top medal nation at each Summer Games', 'Nation en tête du tableau des médailles aux Jeux d’été', 'Führende Medaillennation der Sommerspiele'),
    headers: HDR(['Year', 'Host', 'Top nation'], ['Année', 'Hôte', 'Nation en tête'], ['Jahr', 'Gastgeber', 'Führende Nation']),
    answerCol: 2, minutes: minutesFor(topRows.length), rows: topRows,
  });

  /* 9. Most decorated Olympians (medals counted from the medallist lists, individual + team) */
  const top = [...athletes]
    .map((a) => ({ a, n: a.honours.length, name: a.f.name }))
    .sort((x, y) => y.n - x.n || x.name.localeCompare(y.name))
    .slice(0, 20);
  const acc = personAccept(top.map((t) => t.name));
  const decRows = top.map((t, i) => {
    const counts = new Map();
    for (const h of t.a.honours) { const c = canonNoc(h.noc, h.year); counts.set(c, (counts.get(c) ?? 0) + 1); }
    const [mainCode] = [...counts.entries()].sort((x, y) => y[1] - x[1])[0];
    const mainYear = t.a.honours.find((h) => canonNoc(h.noc, h.year) === mainCode).year;
    return { cells: [String(i + 1), t.name, teamName(mainCode, mainYear), String(t.n)], accept: acc[i] };
  });
  lists.push({
    id: 'oly-most-decorated',
    title: L('Most decorated Olympians', 'Olympiens les plus médaillés', 'Erfolgreichste Olympioniken'),
    headers: HDR(['Rank', 'Athlete', 'Country', 'Medals'], ['Rang', 'Athlète', 'Pays', 'Médailles'], ['Rang', 'Athlet', 'Land', 'Medaillen']),
    answerCol: 1, minutes: minutesFor(decRows.length), rows: decRows,
  });

  return lists;
}
