/* Editorial constants for the 30 current NBA franchises (conference, division, official
   3-letter code, brand colours, mascot type, Wikipedia article title and city label).
   Everything else about teams (history, coordinates, country, US state) is fetched.
   Brand colours: primary colour as background; the text colour is picked at build time
   from the secondary colour / white / black, whichever reads best (contrast ≥ 4.5). */
export const CURRENT = [
  // title = Wikipedia article (used to fetch infobox city); name = display name; city = label
  { title: 'Atlanta Hawks', name: 'Atlanta Hawks', city: 'Atlanta', short: 'ATL', group: 'east', division: 'southeast', bg: '#E03A3E', fg: '#C1D32F', mascot: 'mascot-animal' },
  { title: 'Boston Celtics', name: 'Boston Celtics', city: 'Boston', short: 'BOS', group: 'east', division: 'atlantic', bg: '#007A33', fg: '#FFFFFF', mascot: 'mascot-person' },
  { title: 'Brooklyn Nets', name: 'Brooklyn Nets', city: 'Brooklyn', short: 'BKN', group: 'east', division: 'atlantic', bg: '#000000', fg: '#FFFFFF', mascot: 'mascot-object' },
  { title: 'Charlotte Hornets', name: 'Charlotte Hornets', city: 'Charlotte', short: 'CHA', group: 'east', division: 'southeast', bg: '#1D1160', fg: '#00788C', mascot: 'mascot-animal' },
  { title: 'Chicago Bulls', name: 'Chicago Bulls', city: 'Chicago', short: 'CHI', group: 'east', division: 'central', bg: '#CE1141', fg: '#000000', mascot: 'mascot-animal' },
  { title: 'Cleveland Cavaliers', name: 'Cleveland Cavaliers', city: 'Cleveland', short: 'CLE', group: 'east', division: 'central', bg: '#860038', fg: '#FDBB30', mascot: 'mascot-person' },
  { title: 'Dallas Mavericks', name: 'Dallas Mavericks', city: 'Dallas', short: 'DAL', group: 'west', division: 'southwest', bg: '#00538C', fg: '#B8C4CA', mascot: 'mascot-animal' },
  { title: 'Denver Nuggets', name: 'Denver Nuggets', city: 'Denver', short: 'DEN', group: 'west', division: 'northwest', bg: '#0E2240', fg: '#FEC524', mascot: 'mascot-object' },
  { title: 'Detroit Pistons', name: 'Detroit Pistons', city: 'Detroit', short: 'DET', group: 'east', division: 'central', bg: '#C8102E', fg: '#1D42BA', mascot: 'mascot-object' },
  { title: 'Golden State Warriors', name: 'Golden State Warriors', city: 'San Francisco', short: 'GSW', group: 'west', division: 'pacific', bg: '#1D428A', fg: '#FFC72C', mascot: 'mascot-person' },
  { title: 'Houston Rockets', name: 'Houston Rockets', city: 'Houston', short: 'HOU', group: 'west', division: 'southwest', bg: '#CE1141', fg: '#C4CED4', mascot: 'mascot-object' },
  { title: 'Indiana Pacers', name: 'Indiana Pacers', city: 'Indianapolis', short: 'IND', group: 'east', division: 'central', bg: '#002D62', fg: '#FDBB30', mascot: 'mascot-person' },
  { title: 'Los Angeles Clippers', name: 'Los Angeles Clippers', city: 'Los Angeles', short: 'LAC', group: 'west', division: 'pacific', bg: '#C8102E', fg: '#1D428A', mascot: 'mascot-object' },
  { title: 'Los Angeles Lakers', name: 'Los Angeles Lakers', city: 'Los Angeles', short: 'LAL', group: 'west', division: 'pacific', bg: '#552583', fg: '#FDB927', mascot: 'mascot-person' },
  { title: 'Memphis Grizzlies', name: 'Memphis Grizzlies', city: 'Memphis', short: 'MEM', group: 'west', division: 'southwest', bg: '#5D76A9', fg: '#12173F', mascot: 'mascot-animal' },
  { title: 'Miami Heat', name: 'Miami Heat', city: 'Miami', short: 'MIA', group: 'east', division: 'southeast', bg: '#98002E', fg: '#F9A01B', mascot: 'mascot-nature' },
  { title: 'Milwaukee Bucks', name: 'Milwaukee Bucks', city: 'Milwaukee', short: 'MIL', group: 'east', division: 'central', bg: '#00471B', fg: '#EEE1C6', mascot: 'mascot-animal' },
  { title: 'Minnesota Timberwolves', name: 'Minnesota Timberwolves', city: 'Minneapolis', short: 'MIN', group: 'west', division: 'northwest', bg: '#0C2340', fg: '#78BE20', mascot: 'mascot-animal' },
  { title: 'New Orleans Pelicans', name: 'New Orleans Pelicans', city: 'New Orleans', short: 'NOP', group: 'west', division: 'southwest', bg: '#0C2340', fg: '#C8102E', mascot: 'mascot-animal' },
  { title: 'New York Knicks', name: 'New York Knicks', city: 'New York', short: 'NYK', group: 'east', division: 'atlantic', bg: '#006BB6', fg: '#F58426', mascot: 'mascot-person' },
  { title: 'Oklahoma City Thunder', name: 'Oklahoma City Thunder', city: 'Oklahoma City', short: 'OKC', group: 'west', division: 'northwest', bg: '#007AC1', fg: '#EF3B24', mascot: 'mascot-nature' },
  { title: 'Orlando Magic', name: 'Orlando Magic', city: 'Orlando', short: 'ORL', group: 'east', division: 'southeast', bg: '#0077C0', fg: '#C4CED4', mascot: 'mascot-object' },
  { title: 'Philadelphia 76ers', name: 'Philadelphia 76ers', city: 'Philadelphia', short: 'PHI', group: 'east', division: 'atlantic', bg: '#006BB6', fg: '#ED174C', mascot: 'mascot-object' },
  { title: 'Phoenix Suns', name: 'Phoenix Suns', city: 'Phoenix', short: 'PHX', group: 'west', division: 'pacific', bg: '#1D1160', fg: '#E56020', mascot: 'mascot-nature' },
  { title: 'Portland Trail Blazers', name: 'Portland Trail Blazers', city: 'Portland', short: 'POR', group: 'west', division: 'northwest', bg: '#E03A3E', fg: '#000000', mascot: 'mascot-person' },
  { title: 'Sacramento Kings', name: 'Sacramento Kings', city: 'Sacramento', short: 'SAC', group: 'west', division: 'pacific', bg: '#5A2D81', fg: '#63727A', mascot: 'mascot-person' },
  { title: 'San Antonio Spurs', name: 'San Antonio Spurs', city: 'San Antonio', short: 'SAS', group: 'west', division: 'southwest', bg: '#C4CED4', fg: '#000000', mascot: 'mascot-object' },
  { title: 'Toronto Raptors', name: 'Toronto Raptors', city: 'Toronto', short: 'TOR', group: 'east', division: 'atlantic', bg: '#CE1141', fg: '#000000', mascot: 'mascot-animal' },
  { title: 'Utah Jazz', name: 'Utah Jazz', city: 'Salt Lake City', short: 'UTA', group: 'west', division: 'northwest', bg: '#002B5C', fg: '#F9A01B', mascot: 'mascot-object' },
  { title: 'Washington Wizards', name: 'Washington Wizards', city: 'Washington', short: 'WAS', group: 'east', division: 'southeast', bg: '#E31837', fg: '#002B5C', mascot: 'mascot-person' },
];

/* Lineage edges that the Wikipedia relocation tables do not show (renames inside one franchise).
   Each pair is [older display name, newer display name]. Checked by build-teams.js: both names must
   occur in the fetched pages (the relocation tables) or the build fails. */
export const RENAMES = [
  ['Capital Bullets', 'Washington Bullets'],
  ['Washington Bullets', 'Washington Wizards'],
  ['San Francisco Warriors', 'Golden State Warriors'],
  ['Charlotte Bobcats', 'Charlotte Hornets'],
  ['New Orleans Hornets', 'New Orleans Pelicans'],
];

/* Display-name overrides for table rows that share a name with a current franchise. Key: "<table>:<row text>". */
export const DISPLAY_OVERRIDE = {
  'relocated:Charlotte Hornets': 'Charlotte Hornets (1988)',
  'defunct:Denver Nuggets': 'Denver Nuggets (1949)',
  'defunct:Baltimore Bullets': 'Baltimore Bullets (1947)',
};

/* Wikipedia article titles for lineage nodes whose link target is another (current) article. Key = display name. */
export const ARTICLE_OVERRIDE = {
  'Charlotte Hornets (1988)': 'Charlotte Hornets (1988–2002)',
};

/* Name a franchise carried in a season (season end year ranges, inclusive), where the lineage tables do not
   give it. Used by rosters.js to pick the right season page ("2004–05 Charlotte Bobcats season"). */
export const SEASON_NAMES = {
  'nba-cha': [[2004, 2014, 'Charlotte Bobcats'], [2015, 2026, 'Charlotte Hornets']],
  'nba-nop': [[2003, 2013, 'New Orleans Hornets'], [2014, 2026, 'New Orleans Pelicans']],
  'nba-was': [[1974, 1974, 'Capital Bullets'], [1975, 1997, 'Washington Bullets'], [1998, 2026, 'Washington Wizards']],
  'nba-gsw': [[1963, 1971, 'San Francisco Warriors'], [1972, 2026, 'Golden State Warriors']],
};

/* City of a former (relocated) name → Wikipedia title used for its coordinates. Key = city text
   taken from the team name (e.g. "Fort Wayne" from "Fort Wayne Pistons"). null = no single city (skipped). */
export const CITY_TITLE = {
  'Fort Wayne': 'Fort Wayne, Indiana',
  'Rochester': 'Rochester, New York',
  'Syracuse': 'Syracuse, New York',
  'Kansas City': 'Kansas City, Missouri',
  'Kansas City–Omaha': 'Kansas City, Missouri',
  'Omaha': 'Omaha, Nebraska',
  'Charlotte': 'Charlotte, North Carolina',
  'Buffalo': 'Buffalo, New York',
  'St. Louis': 'St. Louis, Missouri',
  'Washington': 'Washington, D.C.',
  'New York': 'New York City',
  'New Jersey': 'New Jersey',
  'Tri-Cities': null,
  'Capital': null,
};
