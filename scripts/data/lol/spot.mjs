// Spot-check helper: prints key fields for chosen players and the fame distribution.
import { readFileSync } from 'node:fs';
import { OUT } from './lib.mjs';
import { join } from 'node:path';
const P = JSON.parse(readFileSync(join(OUT, 'players.json'), 'utf8'));
const names = process.argv.slice(2).length ? process.argv.slice(2) : ['Faker','Caps','Uzi','Rookie','Deft','Bjergsen','Perkz','Jankos','Ruler','Chovy'];
for (const n of names) {
  const p = P.find((x) => x.name.toLowerCase() === n.toLowerCase());
  if (!p) { console.log(`${n}: NOT FOUND`); continue; }
  const h = p.honours.map((x) => `${x.year}:${x.kind}${x.league ? '/' + x.league : ''}:${x.teamId?.replace('lol-', '')}`).join(' ');
  console.log(`${p.name} fame=${p.fame} nat=${p.nationality} pos=${p.positions} wApp=${p.stats.worldsAppearances} games=${p.stats.games ?? '-'} kda=${p.stats.kda ?? '-'} wr=${p.stats.winRate ?? '-'} sig=${p.extra.signature} alias=${p.aliases.slice(0,3)}\n   honours: ${h}\n   stints: ${p.stints.map((s) => `${s.teamId.replace('lol-', '')} ${s.from}-${s.to ?? 'now'}`).join('; ')}`);
}
const f = (t) => P.filter((p) => p.fame >= t).length;
console.log(`fame>=70: ${f(70)}, >=50: ${f(50)}, >=90: ${f(90)}, distinct fame values: ${new Set(P.map((p) => p.fame)).size}`);
console.log('top 30:', P.slice(0, 30).map((p) => `${p.name}(${p.fame})`).join(' '));
