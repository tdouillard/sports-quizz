/* Sports and games. The home page and the shell read this file; each game lives in src/games/<id>/. */

export const SPORTS = [
  { id: 'nba', icon: 'basketball', name: { en: 'NBA', fr: 'NBA', de: 'NBA' } },
  { id: 'football', icon: 'ball', name: { en: 'Football', fr: 'Football', de: 'Fußball' } },
  { id: 'olympics', icon: 'medal', name: { en: 'Olympics', fr: 'JO', de: 'Olympia' } },
  { id: 'lol', icon: 'gamepad', name: { en: 'LoL Esports', fr: 'LoL Esport', de: 'LoL E-Sport' } },
];

/* Sport key of a game that belongs to no sport (sports: [ALL_SPORTS]). Its stats and progress use this key too. */
export const ALL_SPORTS = 'all';

/* cadence: 'daily' (new puzzle every UTC day; all games) or 'weekly' (supported by the shell, no game uses it now).
   Every game also has a practice mode.
   sports: the sport ids the game is played for, or [ALL_SPORTS] for a game that belongs to no sport.
   mins: rough time to finish, shown on the home page. Order here is the order of the home page. */
export const GAMES = [
  {
    id: 'mystery', icon: 'quiz', cadence: 'daily', mins: 3, sports: ['nba', 'football', 'olympics', 'lol'],
    name: { en: 'Mystery player', fr: 'Joueur mystère', de: 'Geheimer Spieler' },
    desc: { en: 'Guess the player: each guess shows which details match.', fr: 'Trouvez le joueur : chaque essai montre ce qui correspond.', de: 'Errate den Spieler: jeder Versuch zeigt, was passt.' },
  },
  {
    id: 'cross-grid', icon: 'crossword', cadence: 'daily', mins: 5, sports: ['nba', 'football', 'olympics', 'lol'],
    name: { en: 'Cross grid', fr: 'Grille croisée', de: 'Kreuzgitter' },
    desc: { en: 'Name a player who fits both the row and the column.', fr: 'Un joueur qui correspond à la ligne et à la colonne.', de: 'Ein Spieler, der zu Zeile und Spalte passt.' },
  },
  {
    id: 'connections', icon: 'link', cadence: 'daily', mins: 4, sports: ['nba', 'football', 'olympics', 'lol'],
    name: { en: 'Connections', fr: 'Connexions', de: 'Verbindungen' },
    desc: { en: 'Sort 16 names into 4 hidden groups.', fr: 'Classez 16 noms en 4 groupes cachés.', de: 'Ordne 16 Namen in 4 versteckte Gruppen.' },
  },
  {
    id: 'career-map', icon: 'map', cadence: 'daily', mins: 2, sports: ['nba', 'football', 'olympics', 'lol'],
    name: { en: 'Career map', fr: 'Carte de carrière', de: 'Karriere-Karte' },
    desc: { en: 'Follow the arrows on the map and name the player.', fr: 'Suivez les flèches sur la carte et trouvez le joueur.', de: 'Folge den Pfeilen auf der Karte und nenne den Spieler.' },
  },
  {
    id: 'fill-list', icon: 'list', cadence: 'daily', mins: 3, sports: ['nba', 'football', 'olympics', 'lol'],
    name: { en: 'Fill the list', fr: 'Complétez la liste', de: 'Liste füllen' },
    desc: { en: 'Champions, winners, hosts: name them all before time runs out.', fr: 'Champions, vainqueurs, hôtes : tous avant la fin du temps.', de: 'Meister, Sieger, Gastgeber: alle, bevor die Zeit abläuft.' },
  },
  {
    id: 'higher-lower', icon: 'up', cadence: 'daily', mins: 2, sports: ['nba', 'football', 'olympics', 'lol'],
    name: { en: 'Higher or lower', fr: 'Plus ou moins', de: 'Höher oder tiefer' },
    desc: { en: 'Who has more? Keep the streak going.', fr: 'Qui en a le plus ? Gardez la série.', de: 'Wer hat mehr? Halte die Serie.' },
  },
  {
    id: 'league-pick', icon: 'shuffle', cadence: 'daily', mins: 1, sports: ['nba', 'football', 'olympics', 'lol'],
    name: { en: 'Which one?', fr: 'Lequel ?', de: 'Welche?' },
    desc: { en: '10 quick rounds: pick the right league, conference, country or region.', fr: '10 manches rapides : la bonne ligue, conférence, pays ou région.', de: '10 schnelle Runden: die richtige Liga, Conference, Land oder Region.' },
  },
  {
    id: 'logic-grid', icon: 'puzzle', cadence: 'daily', mins: 15, sports: ['nba', 'football', 'olympics', 'lol'],
    name: { en: 'Logic grid', fr: 'Grille logique', de: 'Logikgitter' },
    desc: { en: 'Follow the hints from cell to cell to find every team in the grid.', fr: 'Suivez les indices de case en case pour trouver toutes les équipes de la grille.', de: 'Folge den Hinweisen von Feld zu Feld und finde alle Teams im Gitter.' },
  },
  {
    id: 'photo-memory', icon: 'image', cadence: 'daily', mins: 10, sports: [ALL_SPORTS],
    name: { en: 'Photo memory', fr: 'Mémoire photo', de: 'Foto-Gedächtnis' },
    desc: { en: 'Memorise the order of the pictures, then rebuild it. One mistake ends the run.', fr: 'Retenez l’ordre des images, puis reconstituez-le. Une seule erreur met fin à la partie.', de: 'Merke dir die Reihenfolge der Bilder und stelle sie dann nach. Ein Fehler beendet das Spiel.' },
  },
];

export const gameById = (id) => GAMES.find((g) => g.id === id);
export const sportById = (id) => SPORTS.find((s) => s.id === id);

/** True for a game that belongs to no sport (no sport chips, no sport in its URL, its own home section). */
export function isAllSports(game) {
  return game.sports.length === 1 && game.sports[0] === ALL_SPORTS;
}
