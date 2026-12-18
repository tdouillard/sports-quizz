import { readFileSync } from 'node:fs';
const p = JSON.parse(readFileSync('data/nba/players.json', 'utf8'));
const top = p.slice(0, 30).map((x, i) => `${i + 1}. ${x.name} ${x.fame}`);
console.log(top.join('\n'));
const f = (n) => p.findIndex((x) => x.name === n) + 1;
for (const n of ['Andre Iguodala', 'Dirk Nowitzki', 'Dwyane Wade', 'LeBron James', 'Michael Jordan', 'Kobe Bryant']) {
  const x = p.find((y) => y.name === n);
  console.log(n, 'rank', f(n), 'fame', x?.fame, 'stints', JSON.stringify(x?.stints), 'draft', JSON.stringify(x?.extra.draft), 'hof', x?.honours.filter((h) => h.kind === 'hof').length, 'allstar', x?.honours.filter((h) => h.kind === 'all-star').length);
}
const withDraft = p.filter((x) => x.extra.draft).length;
const famous = p.filter((x) => x.fame >= 70);
console.log('draft coverage all', (100 * withDraft / p.length).toFixed(1) + '%', 'fame>=70', (100 * famous.filter((x) => x.extra.draft).length / famous.length).toFixed(1) + '%');
console.log('hof players', p.filter((x) => x.honours.some((h) => h.kind === 'hof')).length, 'all-star players', p.filter((x) => x.honours.some((h) => h.kind === 'all-star')).length);
console.log('disambig', p.filter((x) => x.disambig).map((x) => x.name + ' ' + x.disambig).join('; '));
console.log('size MB', (readFileSync('data/nba/players.json').length / 1e6).toFixed(2));
