import { readFileSync, statSync } from 'node:fs';
const p = JSON.parse(readFileSync('data/nba/players.json', 'utf8'));
console.log('size MB', (statSync('data/nba/players.json').size / 1e6).toFixed(2));
console.log('top20', p.slice(0, 20).map((x) => `${x.name}:${x.fame}`).join(', '));
console.log('fame>=70', p.filter((x) => x.fame >= 70).length, 'fame>=50', p.filter((x) => x.fame >= 50).length);
const want = ['Michael Jordan', 'LeBron James', 'Kobe Bryant', 'Larry Bird', 'Magic Johnson', 'Stephen Curry', 'Tim Duncan', "Shaquille O'Neal", 'Victor Wembanyama', 'Nikola Jokić', 'Bill Russell', 'Wilt Chamberlain'];
for (const n of want) {
  const x = p.find((y) => y.name === n);
  if (!x) { console.log('MISSING', n); continue; }
  console.log(x.name, '|', x.positions.join(''), '|', x.born, '|', x.nationality.join(''), '| h', x.heightCm, '#', x.number, '|', x.extra.college, '| draft', JSON.stringify(x.extra.draft), '| stints', x.stints.map((s) => `${s.teamId}:${s.from}-${s.to}`).join(' '), '| hon', x.honours.filter((h) => h.kind !== 'champion').map((h) => h.kind + h.year).join(','), '| champ', x.honours.filter((h) => h.kind === 'champion').map((h) => h.year).join(','));
}
