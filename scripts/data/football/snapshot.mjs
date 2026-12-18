// Runs every collection step (all cached) and writes .cache/snapshot.json for the build step.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE, REFRESH } from './lib.mjs';
import * as C from './collect.mjs';
import { collectHonours } from './honours.mjs';

const t0 = Date.now();
const log = (m) => console.error(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`);

log(`collecting candidates (refresh=${REFRESH})`);
const all = await C.candidates();
log(`candidates: ${all.length}`);
const chosen = all.slice(0, C.CANDIDATE_CAP);
const ids = chosen.map((c) => c.id);
const base = await C.playerBase(ids); log(`base rows ${base.length}`);
const hasLabel = new Set(base.filter((r) => r.pl).map((r) => r.p));
const noLabel = ids.filter((p) => !hasLabel.has(p));
const names = await C.enNames(noLabel); log(`english names for ${noLabel.length} players without en label: ${Object.keys(names).length} found`);
const positions = await C.playerPositions(ids); log(`positions rows ${positions.length}`);
const awards = await C.playerAwards(ids); log(`award rows ${awards.length}`);
const careers = await C.playerCareers(ids); log(`career rows ${careers.length}`);
const clubIds = [...new Set(careers.map((r) => r.club))];
const clubRows = await C.clubs(clubIds); log(`club rows ${clubRows.length} for ${clubIds.length} clubs`);
const labelIds = [
  ...positions.map((r) => r.pos),
  ...awards.map((r) => r.aw),
  ...clubRows.map((r) => r.lg).filter(Boolean),
  ...clubRows.map((r) => r.cty).filter(Boolean),
  ...clubRows.map((r) => r.sport).filter(Boolean),
  ...base.map((r) => r.sc).filter(Boolean),
  ...base.map((r) => r.cit).filter(Boolean),
];
const labelMap = await C.labels(labelIds); log(`labels ${Object.keys(labelMap).length}`);
const countryIds = [...new Set([...clubRows.map((r) => r.cty), ...base.map((r) => r.sc), ...base.map((r) => r.cit)].filter(Boolean))];
const iso = await C.countryCodes(countryIds); log(`iso codes ${Object.keys(iso).length} of ${countryIds.length}`);
const wiki = await C.wikiPages(); log(`wiki pages ${Object.keys(wiki).length}`);
const fifa = await C.fifaCodes(); log(`fifa codes ${Object.keys(fifa).length}`);

mkdirSync(CACHE, { recursive: true });
writeFileSync(join(CACHE, 'fifa-codes.json'), JSON.stringify(fifa));

// clubs with no usable country: country of their city or successor state
const gb = new Set(['England', 'Scotland', 'Wales', 'Northern Ireland']);
const noCountry = [...new Set(clubRows.filter((r) => !r.cty || (!gb.has(labelMap[r.cty]) && !iso[r.cty])).map((r) => r.c))];
const clubIso = await C.clubCountries(noCountry); log(`club country fallback: ${Object.keys(clubIso).length} of ${noCountry.length}`);

const honours = await collectHonours(fifa);
writeFileSync(join(CACHE, 'honours-raw.json'), JSON.stringify(honours));
log(`honours: wc squads ${honours.report.wcSquads} (missing ${honours.report.wcMissing.length}), euro squads ${honours.report.euroSquads} (missing ${honours.report.euroMissing.length}), ucl finals ${honours.report.uclFinals} (missing ${honours.report.uclMissing.length})`);
writeFileSync(join(CACHE, 'snapshot.json'), JSON.stringify({
  candidates: all.length, chosen: ids.length, base, names, positions, awards, careers, clubRows, labelMap, iso, countryIds, clubIso,
}));
log('snapshot written');
