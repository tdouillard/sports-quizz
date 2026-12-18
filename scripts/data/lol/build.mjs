// Step 2 of the LoL pipeline: turn the cached raw downloads into data/lol/{teams,players,lists}.json.
// Needs fetch.mjs to have run first. Pure Node, no dependencies.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE, OUT, classify } from './lib.mjs';
import { COUNTRY, CITY, COUNTRY_CENTRE, TEAM_EXTRA, COLOURS, CHAMP_ALIAS } from './tables.mjs';

const load = (name) => JSON.parse(readFileSync(join(CACHE, `${name}.json`), 'utf8'));
const loadPaged = (prefix) => readdirSync(CACHE)
  .filter((f) => f.startsWith(`${prefix}.p`)).sort((a, b) => parseInt(a.split('.p')[1]) - parseInt(b.split('.p')[1])) // per-page caches
  .flatMap((f) => JSON.parse(readFileSync(join(CACHE, f), 'utf8')));
const loadBatches = (prefix) => readdirSync(CACHE).filter((f) => f.startsWith(`${prefix}-`) && f.endsWith('.json') && !f.includes('.p'))
  .sort().flatMap((f) => JSON.parse(readFileSync(join(CACHE, f), 'utf8')));
const loadTable = (name) => (existsSync(join(CACHE, `${name}.json`)) ? load(name) : loadPaged(name));
const warnings = [];
const warn = (m) => { warnings.push(m); };

// ---------- helpers
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const yearOf = (d) => (d && /^\d{4}/.test(d) ? +d.slice(0, 4) : null);
const ISO = (name) => COUNTRY[name?.trim()] ?? null;
const NON_TEAM = /^(|TBD|TBA|N\/A|-)$/;
const NON_PLAYER_ROLE = /coach|analyst|manager|director|caster|head|owner|assistant|performance|\bgm\b|talent|streamer|sub\b|substitute|trainee|psych|nutrition|physio|operations|scout|ceo/i;
const POS_OF = (role) => {
  const r = (role ?? '').toLowerCase().trim();
  if (/^top/.test(r)) return 'top';
  if (/^jung/.test(r)) return 'jungle';
  if (/^(mid|middle)/.test(r)) return 'mid';
  if (/^(bot|adc|bottom|ad carry)/.test(r)) return 'bot';
  if (/^(support|sup)/.test(r)) return 'support';
  return null;
};

// ---------- 1. tournaments in scope
const tournaments = load('tournaments');
const scope = new Map(); // OverviewPage -> { ...tournament, kind, code }
for (const t of tournaments) { const c = classify(t); if (c) scope.set(t.OverviewPage, { ...t, ...c }); }
const mainPages = (kind) => [...scope.values()].filter((t) => t.kind === kind);

// ---------- 2. team canonicalisation (RenamedTo chains)
const teamRows = loadTable('teams');
const teamByName = new Map(teamRows.map((t) => [t.Name, t]));
const canonCache = new Map();
function canon(name) {
  if (canonCache.has(name)) return canonCache.get(name);
  let cur = name; const seen = new Set();
  while (teamByName.get(cur)?.RenamedTo && !seen.has(cur)) { seen.add(cur); cur = teamByName.get(cur).RenamedTo; }
  canonCache.set(name, cur);
  return cur;
}
const chainNames = new Map(); // canonical -> Set(raw names incl. short)
const addChain = (canonical, raw) => { if (!chainNames.has(canonical)) chainNames.set(canonical, new Set()); if (raw) chainNames.get(canonical).add(raw); };
for (const t of teamRows) addChain(canon(t.Name), t.Name);

// ---------- 3. results, rosters, scoreboard
// In-game names: roster links such as "Loop (Caio Almeida)" carry the real name in brackets; the IGN is the rest.
// Case variants ("Ziriguidun"/"ziriguidun") are merged under the first spelling seen.
const realNameOf = new Map(); // IGN -> real name from brackets
const displayOf = new Map();  // lowercase IGN -> canonical IGN
for (const p of loadTable('players')) if (p.ID) displayOf.set(p.ID.toLowerCase(), p.ID); // Players table spelling wins
const ignOf = (raw) => {
  if (!raw) return '';
  const m = raw.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  const ign = (m ? m[1] : raw).trim();
  if (!ign) return raw.trim();
  const k = ign.toLowerCase();
  if (!displayOf.has(k)) displayOf.set(k, ign);
  const canonical = displayOf.get(k);
  if (m && m[2].trim() && !realNameOf.has(canonical)) realNameOf.set(canonical, m[2].trim());
  return canonical;
};
const results = loadBatches('results');
const rosterRows = loadBatches('rosters')
  .filter((r) => scope.has(r.OverviewPage) && r.Team && !NON_TEAM.test(r.Team) && !NON_PLAYER_ROLE.test(r.Role ?? ''))
  .map((r) => ({ ...r, Player: ignOf(r.Player) }))
  .filter((r) => r.Player);
const games = loadBatches('games');
const sb = loadBatches('scoreboard').map((r) => ({ ...r, Name: ignOf(r.Name) }));

// all teams that appear in scope rosters or results
const teamsInScope = new Set();
for (const r of rosterRows) { const c = canon(r.Team); teamsInScope.add(c); addChain(c, r.Team); }
for (const r of results) if (scope.has(r.OverviewPage)) { const c = canon(r.Team); teamsInScope.add(c); addChain(c, r.Team); }

// league (region) code per team: most frequent regional tournament
const leagueVotes = new Map();
for (const r of rosterRows) {
  const t = scope.get(r.OverviewPage);
  if (t.kind !== 'regional') continue;
  const c = canon(r.Team);
  if (!leagueVotes.has(c)) leagueVotes.set(c, new Map());
  const m = leagueVotes.get(c); m.set(t.code, (m.get(t.code) ?? 0) + 1);
}
const teamLeague = (c) => { const m = leagueVotes.get(c); if (!m) return 'other'; return [...m].sort((a, b) => b[1] - a[1])[0][0]; };

// ---------- 4. honours: worlds / msi / regional titles
const winnersOf = (page) => results.filter((r) => r.OverviewPage === page && r.Place === '1' && r.Team);
const runnersOf = (page) => results.filter((r) => r.OverviewPage === page && r.Place === '2' && r.Team);
const pagesOf = (t) => { const base = t.OverviewPage.replace(/\/Main Event$/, ''); return [base, `${base}/Main Event`]; };
const rostersFor = (pages, team) => rosterRows.filter((r) => pages.includes(r.OverviewPage) && canon(r.Team) === team);

const honours = new Map(); // player -> [honour]
const addHonour = (player, h) => {
  if (!honours.has(player)) honours.set(player, []);
  const list = honours.get(player);
  if (!list.some((x) => x.kind === h.kind && x.year === h.year && x.teamId === h.teamId && x.league === h.league)) list.push(h);
};
const titles = []; // for lists: { kind, year, winner, runner, pages }
// One event per year: the Main Event page (2017+) or the base page (2011-2016). Base pages may lack a Year,
// so the year comes from the scoped entry; results/rosters/games are read from base and /Main Event.
for (const t of mainPages('worlds').concat(mainPages('msi'))) {
  if (!/\/Main Event$/.test(t.OverviewPage) && scope.has(`${t.OverviewPage}/Main Event`)) continue; // Main Event entry handles it
  const year = +t.Year;
  const pages = pagesOf(t);
  const win = pages.map(winnersOf).flat()[0];
  const run = pages.map(runnersOf).flat()[0];
  if (!win) { if (year <= 2026) warn(`${t.kind} ${year}: no winner in results`); continue; }
  const winTeam = canon(win.Team);
  const rosterPlayers = [...new Set(rostersFor(pages, winTeam).map((r) => r.Player))];
  if (!rosterPlayers.length) warn(`${t.kind} ${year}: winner ${winTeam} has no roster`);
  for (const p of rosterPlayers) addHonour(p, { kind: t.kind, year, teamId: `lol-${slug(winTeam)}` });
  titles.push({ kind: t.kind, year, winner: win.Team, runner: run?.Team ?? '', pages });
}
for (const t of [...scope.values()].filter((x) => x.kind === 'regional' && x.IsPlayoffs === '1' || (x.kind === 'regional' && /Playoffs|Finals/.test(x.Name)))) {
  // Pre-season, play-in and road-to events are not the split's title.
  if (/Road to|Play-?In|Lock In|Versus|Showdown/i.test(t.Name)) continue;
  const win = winnersOf(t.OverviewPage)[0];
  if (!win) continue;
  const winTeam = canon(win.Team);
  const run = runnersOf(t.OverviewPage)[0];
  let players = rostersFor([t.OverviewPage], winTeam).map((r) => r.Player);
  if (!players.length) players = rostersFor([t.OverviewPage.replace(/ Playoffs$/, ' Season'), t.OverviewPage.replace(/Playoffs$/, 'Season')], winTeam).map((r) => r.Player);
  if (!players.length) warn(`regional ${t.Name}: winner ${winTeam} has no roster`);
  for (const p of [...new Set(players)]) addHonour(p, { kind: 'regional-title', year: +t.Year, teamId: `lol-${slug(winTeam)}`, league: t.code });
  titles.push({ kind: 'regional', code: t.code, year: +t.Year, name: t.Name, winner: win.Team, runner: run?.Team ?? '' });
}

// ---------- 5. players
const playersRows = loadTable('players');
// Leaguepedia sometimes has two Players rows with the same ID (e.g. "Uzi" the player and "Uzi" a caster):
// keep the row with a player role (top/jungle/mid/bot/support) in preference.
const playerRow = new Map();
for (const p of playersRows) {
  const k = p.ID?.toLowerCase();
  if (!k) continue;
  const isPlayer = POS_OF(p.Role) != null;
  const prev = playerRow.get(k);
  if (!prev || (isPlayer && POS_OF(prev.Role) == null)) playerRow.set(k, p);
}
const rowFor = (ign) => playerRow.get(ign.toLowerCase()) ?? {};
const tenures = loadBatches('tenures').map((t) => ({ ...t, Player: ignOf(t.Player) }));
const rosterPlayers = new Set(rosterRows.map((r) => r.Player));
const playerIds = [...new Set([...rosterPlayers, ...honours.keys()])].filter((id) => id && !NON_TEAM.test(id));

// career team-years from rosters (fallback when Tenures is missing)
const rosterYears = new Map(); // player -> Map(team -> Set(year))
const posCount = new Map();   // player -> Map(pos -> n)
for (const r of rosterRows) {
  const t = scope.get(r.OverviewPage);
  const c = canon(r.Team);
  if (!rosterYears.has(r.Player)) rosterYears.set(r.Player, new Map());
  const ty = rosterYears.get(r.Player);
  if (!ty.has(c)) ty.set(c, new Set());
  ty.get(c).add(+t.Year);
  const pos = POS_OF(r.Role);
  if (pos) {
    if (!posCount.has(r.Player)) posCount.set(r.Player, new Map());
    const m = posCount.get(r.Player); m.set(pos, (m.get(pos) ?? 0) + 1);
  }
}
const tenuresBy = new Map();
for (const t of tenures) { if (!tenuresBy.has(t.Player)) tenuresBy.set(t.Player, []); tenuresBy.get(t.Player).push(t); }

// Scoreboard aggregates (regular games in scope tournaments)
const sbBy = new Map(); // ign -> { games, wins, K, D, A, champs: Map }
for (const r of sb) {
  if (!r.Name) continue;
  if (!sbBy.has(r.Name)) sbBy.set(r.Name, { games: 0, wins: 0, K: 0, D: 0, A: 0, champs: new Map() });
  const s = sbBy.get(r.Name);
  const n = +r.N || 0;
  s.games += n;
  if (r.PlayerWin === 'Yes') s.wins += n;
  s.K += +r.K || 0; s.D += +r.D || 0; s.A += +r.A || 0;
  if (r.Champion) s.champs.set(r.Champion, (s.champs.get(r.Champion) ?? 0) + n);
}

// Data Dragon champion names
const ddFile = readdirSync(CACHE).find((f) => f.startsWith('ddragon-champions-'));
const dd = JSON.parse(readFileSync(join(CACHE, ddFile), 'utf8')).data;
const key = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const ddIndex = new Map();
for (const c of Object.values(dd)) { ddIndex.set(key(c.name), c.name); ddIndex.set(key(c.id), c.name); }
const champName = (raw) => {
  const k = key(raw);
  if (CHAMP_ALIAS[k]) return CHAMP_ALIAS[k];
  if (ddIndex.has(k)) return ddIndex.get(k);
  warn(`champion not in Data Dragon: ${raw}`);
  return raw;
};

// Build player objects
const usedIds = new Set();
const teamsOut = new Map(); // canonical -> team object
const positionsOf = (p) => {
  const m = posCount.get(p); if (!m) return null;
  const total = [...m.values()].reduce((a, b) => a + b, 0);
  const list = [...m].filter(([, n]) => n >= 3 || n / total >= 0.25).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  return list.slice(0, 2);
};

const stintsOf = (ign) => {
  const out = [];
  const ts = tenuresBy.get(ign) ?? [];
  const seen = new Set();
  for (const t of ts) {
    const c = canon(t.Team);
    if (!teamsInScope.has(c)) continue;
    const from = yearOf(t.DateJoin);
    const current = t.IsCurrent === '1';
    const to = current ? null : yearOf(t.DateLeave);
    if (from == null) continue;
    out.push({ teamId: `lol-${slug(c)}`, from, to: current ? null : (to ?? from) });
    seen.add(c);
  }
  // roster-derived stints for teams without a tenure row
  for (const [c, years] of rosterYears.get(ign) ?? []) {
    if (seen.has(c)) continue;
    const ys = [...years].sort((a, b) => a - b);
    out.push({ teamId: `lol-${slug(c)}`, from: ys[0], to: ys[ys.length - 1] });
  }
  out.sort((a, b) => a.from - b.from || (a.to ?? 9999) - (b.to ?? 9999));
  // merge duplicates of the same team
  return out.filter((s, i) => !out.slice(0, i).some((o) => o.teamId === s.teamId && o.from === s.from && o.to === s.to));
};

const players = [];
for (const ign of playerIds) {
  // Keep players with at least one pro game on a scoreboard or a title; roster-only names (subs, depth) are left out.
  if (!sbBy.get(ign)?.games && !(honours.get(ign)?.length)) continue;
  const row = rowFor(ign);
  const stints = stintsOf(ign);
  const hon = (honours.get(ign) ?? []).sort((a, b) => a.year - b.year || a.kind.localeCompare(b.kind));
  const worldsAppearances = new Set(rosterRows.filter((r) => r.Player === ign && scope.get(r.OverviewPage).kind === 'worlds').map((r) => r.OverviewPage.replace('/Main Event', ''))).size;
  const sbs = sbBy.get(ign);
  const stats = { worldsAppearances };
  if (sbs && sbs.games) {
    stats.games = sbs.games;
    stats.kda = +(((sbs.K + sbs.A) / Math.max(sbs.D, 1))).toFixed(2);
    stats.winRate = +(sbs.wins / sbs.games).toFixed(3);
  }
  const signature = sbs ? [...sbs.champs].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => champName(c)) : [];
  // fame inputs
  const worldsTitles = hon.filter((h) => h.kind === 'worlds').length;
  const msiTitles = hon.filter((h) => h.kind === 'msi').length;
  const regionalTitles = hon.filter((h) => h.kind === 'regional-title').length;
  const years = stints.length ? Math.max(...stints.map((s) => s.to ?? 2026)) - Math.min(...stints.map((s) => s.from)) + 1 : 0;
  const score = 15 * worldsTitles + 6 * msiTitles + 2 * worldsAppearances + 3 * regionalTitles + 0.5 * years + Math.min(sbs?.games ?? 0, 800) / 80;

  const nat = (row.Nationality || row.NationalityPrimary || '').split(',').map((s) => ISO(s)).filter(Boolean);
  const countryIso = ISO(row.Country);
  // Players without a Players row get their country from the org they last played for (filled after teams are built).
  const nationality = [...new Set([...nat, countryIso].filter(Boolean))];

  const aliases = [];
  if (realNameOf.get(ign) && !row.Name) aliases.push(realNameOf.get(ign));
  if (row.Name && row.Name !== ign) aliases.push(row.Name);
  if (row.NativeName && row.NativeName !== ign && row.NativeName !== row.Name) aliases.push(row.NativeName);
  for (const t of tenuresBy.get(ign) ?? []) {
    const n = (t.NameLeave || '').trim();
    if (n && n !== ign && !aliases.includes(n) && !teamsInScope.has(canon(n)) && n.length < 40 && !/\(|\)/.test(n)) aliases.push(n);
  }

  let id = `lol-${slug(ign)}`;
  if (usedIds.has(id)) id = `${id}-${slug(row.Name || 'x')}`;
  usedIds.add(id);
  const pos = positionsOf(ign) ?? (POS_OF(row.Role) ? [POS_OF(row.Role)] : []);
  if (!pos.length) warn(`no position for ${ign}`);

  players.push({
    id, name: ign, aliases,
    fame: 0, // set after ranking
    _score: score,
    nationality,
    born: row.Birthdate || null,
    positions: pos,
    stints,
    honours: hon.map(({ kind, year, teamId, league }) => ({ kind, year, ...(teamId ? { teamId } : {}), ...(league ? { league } : {}) })),
    stats,
    extra: { signature, ign },
  });
}

// fame = rank-anchored scale over the score ranking (rank 0 = best):
// rank 0 → 100, rank 200 → 70, rank 600 → 50, last → 0; piecewise linear, so ~200 players ≥ 70 and ~600 ≥ 50.
const ranked = [...players].sort((a, b) => b._score - a._score);
const N = ranked.length;
const fameAt = (r) => {
  if (r === 0) return 100;
  if (r <= 200) return 99 - ((r - 1) * 29) / 199;
  if (r <= 600) return 70 - ((r - 200) * 20) / 400;
  return Math.max(0, 50 - ((r - 600) * 50) / Math.max(N - 600, 1));
};
ranked.forEach((p, r) => { p.fame = Math.round(fameAt(r)); });
for (const p of players) delete p._score;
players.sort((a, b) => b.fame - a.fame || a.name.localeCompare(b.name));

// ---------- 6. teams output
for (const c of [...teamsInScope].filter((x) => x && x.trim())) {
  const raw = chainNames.get(c) ?? new Set([c]);
  const row = teamByName.get(c) ?? {};
  const shorts = [...raw].map((n) => teamByName.get(n)?.Short).filter(Boolean);
  const short = (row.Short && row.Short.length <= 4 ? row.Short : (shorts.find((s) => s.length <= 4) ?? c.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase()));
  const extra = TEAM_EXTRA[c] ?? [];
  const aliases = [...new Set([...raw, ...shorts, ...extra].filter((a) => a && a !== c))];
  const countryLoc = (row.Location || '').split(',').map((s) => s.trim()).filter(Boolean);
  const countryName = countryLoc.length ? countryLoc[countryLoc.length - 1] : '';
  let country = ISO(countryName);
  const league = teamLeague(c);
  if (!country) country = { lck: 'kr', lpl: 'cn', lcs: 'us', lcp: 'tw', pcs: 'tw', lms: 'tw', vcs: 'vn', cblol: 'br', ljl: 'jp', lla: 'mx' }[league] ?? null;
  if (!country) {
    // No location: the most common nationality among the team's players (approximate, see README).
    const counts = new Map();
    for (const p of players) if (p.stints.some((s) => s.teamId === `lol-${slug(c)}`)) for (const n of p.nationality.slice(0, 1)) counts.set(n, (counts.get(n) ?? 0) + 1);
    country = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    if (!country) { warn(`no country for team ${c} (${row.Location})`); country = 'xx'; }
  }
  const cityName = countryLoc.length > 1 ? countryLoc[0] : (CITY[countryName] ? countryName : null);
  const cityKey = countryLoc.length > 1 ? countryLoc[0] : null;
  // Known city → its coordinates; otherwise the country's main city (not its geographic centre).
  let city = cityKey ?? (COUNTRY_CENTRE[country]?.city ?? '');
  let coords = CITY[city] ?? (COUNTRY_CENTRE[country] ? [COUNTRY_CENTRE[country].lat, COUNTRY_CENTRE[country].lng] : [0, 0]);
  if (cityKey && !CITY[cityKey]) warn(`no coords for city ${cityKey} (${c})`);
  const colours = COLOURS[c.toLowerCase()] ?? COLOURS.default;
  teamsOut.set(c, {
    id: `lol-${slug(c)}`, name: c, short,
    aliases, country: country.toLowerCase(), city,
    lat: coords[0], lng: coords[1],
    colours: readableColours(colours),
    league, group: league,
    active: row.IsDisbanded !== '1',
  });
}
function readableColours([bg, fg]) {
  // keep brand background; switch the text to black/white when the pair is below WCAG 4.5:1
  const L = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const cr = (a, b) => { const [x, y] = [L(a), L(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  if (cr(bg, fg) >= 4.5) return [bg, fg];
  return [bg, cr(bg, '#000000') >= cr(bg, '#FFFFFF') ? '#000000' : '#FFFFFF'];
}

// Nationality fallback: country of the org the player last appeared for (approximate; no Players row).
const countryOfTeamId = new Map([...teamsOut.values()].map((t) => [t.id, t.country]));
for (const p of players) {
  if (p.nationality.length) continue;
  const last = stintsOf(p.name).sort((a, b) => (b.to ?? 9999) - (a.to ?? 9999) || b.from - a.from)[0];
  const iso = last && countryOfTeamId.get(last.teamId);
  if (iso && iso !== 'xx') p.nationality = [iso];
  else warn(`no nationality for ${p.name}`);
}

// Stints reference teams: make sure every stint teamId exists
const teamIdsOut = new Set([...teamsOut.values()].map((t) => t.id));
for (const p of players) p.stints = p.stints.filter((s) => { if (!teamIdsOut.has(s.teamId)) { warn(`stint team ${s.teamId} for ${p.name} missing`); return false; } return true; });
for (const p of players) for (const h of p.honours) if (h.teamId && !teamIdsOut.has(h.teamId)) warn(`honour team ${h.teamId} for ${p.name} missing`);
const teams = [...teamsOut.values()].sort((a, b) => a.name.localeCompare(b.name));

// ---------- 7. lists
const teamAccept = (raw) => { const c = canon(raw); return [...new Set([c, raw, ...(chainNames.get(c) ?? []), ...(TEAM_EXTRA[c] ?? []), teamByName.get(c)?.Short].filter(Boolean))]; };
const minutesFor = (n) => Math.max(3, Math.round(n / 8));
function listOf(id, title, headers, rows) {
  return { id, title, headers, answerCol: 1, minutes: minutesFor(rows.length), rows };
}
// Final series score: games between the two finalists on the last day they met in the event.
const T = (en, fr, de) => ({ en, fr, de });
const finalsRows = (kind) => titles.filter((x) => x.kind === kind).sort((a, b) => a.year - b.year).map((x) => ({
  cells: [String(x.year), x.winner, x.runner],
  accept: teamAccept(x.winner),
}));
const regionalRows = (code) => titles.filter((x) => x.kind === 'regional' && x.code === code).sort((a, b) => a.year - b.year)
  .map((x) => ({ cells: [x.name.replace(/\s*(Playoffs|Finals)$/i, '').trim(), x.winner, x.runner], accept: teamAccept(x.winner) }));

const lists = [];
const finalsWorlds = finalsRows('worlds');
if (finalsWorlds.length) lists.push(listOf('lol-worlds-finals',
  T('Worlds finals (2011–2025)', 'Finales des Worlds (2011–2025)', 'Worlds-Finals (2011–2025)'),
  { en: ['Year', 'Winner', 'Runner-up'], fr: ['Année', 'Vainqueur', 'Finaliste'], de: ['Jahr', 'Sieger', 'Finalist'] },
  finalsWorlds));
const finalsMsi = finalsRows('msi');
if (finalsMsi.length) lists.push(listOf('lol-msi-finals',
  T('MSI champions', 'Champions du MSI', 'MSI-Meister'),
  { en: ['Year', 'Winner', 'Runner-up'], fr: ['Année', 'Vainqueur', 'Finaliste'], de: ['Jahr', 'Sieger', 'Finalist'] },
  finalsMsi));
const SPLIT_H = { en: ['Split', 'Champion', 'Runner-up'], fr: ['Split', 'Champion', 'Finaliste'], de: ['Split', 'Meister', 'Finalist'] };
for (const [id, code, t] of [
  ['lol-lck-champions', 'lck', T('LCK / OGN champions by split', 'Champions LCK / OGN par split', 'LCK-/OGN-Meister nach Split')],
  ['lol-lpl-champions', 'lpl', T('LPL champions by split', 'Champions LPL par split', 'LPL-Meister nach Split')],
  ['lol-lec-champions', 'lec', T('LEC / EU LCS champions by split', 'Champions LEC / EU LCS par split', 'LEC-/EU-LCS-Meister nach Split')],
  ['lol-lcs-champions', 'lcs', T('NA LCS champions by split', 'Champions NA LCS par split', 'NA-LCS-Meister nach Split')],
  ['lol-cblol-champions', 'cblol', T('CBLOL champions by split', 'Champions CBLOL par split', 'CBLOL-Meister nach Split')],
  ['lol-vcs-champions', 'vcs', T('VCS champions by split', 'Champions VCS par split', 'VCS-Meister nach Split')],
]) {
  const rows = regionalRows(code);
  if (rows.length >= 3) lists.push(listOf(id, t, SPLIT_H, rows));
  else warn(`list ${id} has ${rows.length} rows, skipped`);
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'teams.json'), JSON.stringify(teams));
writeFileSync(join(OUT, 'players.json'), JSON.stringify(players));
writeFileSync(join(OUT, 'lists.json'), JSON.stringify(lists));

const famous = players.filter((p) => p.fame >= 70).length;
console.log(`teams ${teams.length}, players ${players.length} (fame>=70: ${famous}), lists ${lists.length} (${lists.map((l) => `${l.id}:${l.rows.length}`).join(', ')})`);
console.log(`top 20 fame: ${players.slice(0, 20).map((p) => `${p.name}(${p.fame})`).join(', ')}`);
console.log(`warnings: ${warnings.length}`);
for (const w of warnings.slice(0, 60)) console.log(`  - ${w}`);
