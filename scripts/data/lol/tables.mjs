// Hand-written lookup tables for the LoL build (approximate by design, see README).
// Country names as written by Leaguepedia -> ISO 3166-1 alpha-2 (lowercase).
export const COUNTRY = {
  'South Korea': 'kr', 'Korea': 'kr', 'China': 'cn', 'Taiwan': 'tw', 'Hong Kong': 'hk', 'Macau': 'mo', 'Vietnam': 'vn',
  'Japan': 'jp', 'Brazil': 'br', 'Turkey': 'tr', 'Germany': 'de', 'France': 'fr', 'Spain': 'es', 'Italy': 'it', 'Sweden': 'se',
  'Denmark': 'dk', 'Finland': 'fi', 'Norway': 'no', 'Netherlands': 'nl', 'Belgium': 'be', 'Poland': 'pl', 'Russia': 'ru',
  'Ukraine': 'ua', 'Bulgaria': 'bg', 'Romania': 'ro', 'Greece': 'gr', 'Portugal': 'pt', 'Austria': 'at', 'Switzerland': 'ch',
  'United Kingdom': 'gb', 'England': 'gb', 'Scotland': 'gb', 'Wales': 'gb', 'Northern Ireland': 'gb', 'Great Britain': 'gb',
  'Ireland': 'ie', 'Czech Republic': 'cz', 'Czechia': 'cz', 'Hungary': 'hu', 'Croatia': 'hr', 'Serbia': 'rs', 'Slovakia': 'sk',
  'Slovenia': 'si', 'Lithuania': 'lt', 'Latvia': 'lv', 'Estonia': 'ee', 'Belarus': 'by', 'Kazakhstan': 'kz', 'Canada': 'ca',
  'United States': 'us', 'USA': 'us', 'Mexico': 'mx', 'Argentina': 'ar', 'Chile': 'cl', 'Peru': 'pe', 'Colombia': 'co',
  'Australia': 'au', 'New Zealand': 'nz', 'Singapore': 'sg', 'Thailand': 'th', 'Philippines': 'ph', 'Indonesia': 'id',
  'Malaysia': 'my', 'Cambodia': 'kh', 'Laos': 'la', 'Israel': 'il', 'Saudi Arabia': 'sa', 'United Arab Emirates': 'ae',
  'Lebanon': 'lb', 'Egypt': 'eg', 'Morocco': 'ma', 'Jordan': 'jo', 'Iraq': 'iq', 'Iran': 'ir', 'Kuwait': 'kw', 'India': 'in',
  'Pakistan': 'pk', 'South Africa': 'za', 'Armenia': 'am', 'Georgia': 'ge', 'Azerbaijan': 'az', 'Uzbekistan': 'uz',
  'Kyrgyzstan': 'kg', 'Mongolia': 'mn', 'Myanmar': 'mm', 'Bosnia and Herzegovina': 'ba', 'Montenegro': 'me',
  'North Macedonia': 'mk', 'Albania': 'al', 'Cyprus': 'cy', 'Malta': 'mt', 'Luxembourg': 'lu', 'Iceland': 'is',
  'Ecuador': 'ec', 'Venezuela': 've', 'Uruguay': 'uy', 'Paraguay': 'py', 'Bolivia': 'bo', 'Costa Rica': 'cr',
  'Guatemala': 'gt', 'Panama': 'pa', 'Puerto Rico': 'pr', 'Dominican Republic': 'do', 'Jamaica': 'jm', 'Cuba': 'cu',
  'Kosovo': 'xk', 'Moldova': 'md', 'Bahrain': 'bh', 'Qatar': 'qa', 'Oman': 'om', 'Syria': 'sy', 'Tunisia': 'tn', 'Algeria': 'dz',
  'Nepal': 'np', 'Bangladesh': 'bd', 'Sri Lanka': 'lk', 'Brunei': 'bn', 'Cameroon': 'cm', 'Nigeria': 'ng', 'Ghana': 'gh',
};

// Approximate coordinates of org base cities (Leaguepedia Teams.Location "<city>, <country>").
export const CITY = {
  'Seoul': [37.566, 126.978], 'Busan': [35.18, 129.075], 'Gwangju': [35.16, 126.851], 'Daejeon': [36.35, 127.385],
  'Seongnam': [37.42, 127.127], 'Incheon': [37.456, 126.705], 'Shanghai': [31.23, 121.474], 'Beijing': [39.904, 116.407],
  'Shenzhen': [22.543, 114.058], 'Hangzhou': [30.274, 120.155], 'Chengdu': [30.573, 104.067], 'Wuhan': [30.593, 114.305],
  'Nanjing': [32.06, 118.797], 'Guangzhou': [23.13, 113.264], 'Chongqing': [29.563, 106.552], "Xi'an": [34.341, 108.94],
  'Suzhou': [31.299, 120.585], 'Wuxi': [31.491, 120.312], 'Hong Kong': [22.319, 114.169], 'Taipei': [25.033, 121.565],
  'Kaohsiung': [22.627, 120.302], 'Taichung': [24.148, 120.674], 'Tainan': [22.999, 120.227], 'Macau': [22.199, 113.554],
  'Ho Chi Minh City': [10.823, 106.63], 'Hanoi': [21.028, 105.854], 'Da Nang': [16.054, 108.202], 'Can Tho': [10.045, 105.747],
  'Tokyo': [35.676, 139.65], 'Osaka': [34.693, 135.502], 'Fukuoka': [33.59, 130.401], 'Singapore': [1.352, 103.82],
  'Bangkok': [13.756, 100.502], 'Jakarta': [-6.209, 106.846], 'Manila': [14.6, 120.984], 'Kuala Lumpur': [3.139, 101.687],
  'Sao Paulo': [-23.55, -46.633], 'São Paulo': [-23.55, -46.633], 'Rio de Janeiro': [-22.907, -43.173], 'Porto Alegre': [-30.035, -51.218],
  'Belo Horizonte': [-19.92, -43.938], 'Curitiba': [-25.428, -49.273], 'Recife': [-8.047, -34.877], 'Salvador': [-12.971, -38.501],
  'Fortaleza': [-3.732, -38.527], 'Brasilia': [-15.793, -47.883], 'Florianopolis': [-27.595, -48.548], 'Florianópolis': [-27.595, -48.548],
  'Istanbul': [41.009, 28.978], 'Ankara': [39.933, 32.86], 'Berlin': [52.52, 13.405], 'Hamburg': [53.551, 9.994],
  'Cologne': [50.938, 6.96], 'Munich': [48.135, 11.582], 'Gelsenkirchen': [51.508, 7.085], 'Madrid': [40.417, -3.704],
  'Barcelona': [41.386, 2.173], 'Paris': [48.857, 2.352], 'London': [51.507, -0.128], 'Manchester': [53.481, -2.243],
  'Stockholm': [59.329, 18.069], 'Copenhagen': [55.676, 12.568], 'Helsinki': [60.169, 24.938], 'Oslo': [59.913, 10.752],
  'Amsterdam': [52.37, 4.895], 'Brussels': [50.85, 4.352], 'Warsaw': [52.23, 21.012], 'Moscow': [55.756, 37.617],
  'Kyiv': [50.45, 30.523], 'Kiev': [50.45, 30.523], 'Sofia': [42.698, 23.322], 'Bucharest': [44.427, 26.103], 'Athens': [37.984, 23.728],
  'Lisbon': [38.722, -9.139], 'Vienna': [48.208, 16.373], 'Zurich': [47.377, 8.541], 'Prague': [50.075, 14.437],
  'Rome': [41.902, 12.496], 'Milan': [45.464, 9.19], 'Dublin': [53.35, -6.26], 'Budapest': [47.498, 19.04],
  'Zagreb': [45.815, 15.982], 'Belgrade': [44.787, 20.457], 'Bratislava': [48.149, 17.107], 'Tallinn': [59.437, 24.754],
  'Riga': [56.946, 24.105], 'Vilnius': [54.687, 25.28], 'Lyon': [45.764, 4.836], 'Marseille': [43.296, 5.37],
  'Los Angeles': [34.052, -118.244], 'New York': [40.713, -74.006], 'Chicago': [41.878, -87.63], 'Dallas': [32.777, -96.797],
  'Seattle': [47.606, -122.332], 'Atlanta': [33.749, -84.388], 'Miami': [25.762, -80.192], 'San Francisco': [37.775, -122.418],
  'Toronto': [43.653, -79.383], 'Vancouver': [49.283, -123.121], 'Montreal': [45.501, -73.567], 'Mexico City': [19.433, -99.133],
  'Buenos Aires': [-34.604, -58.382], 'Santiago': [-33.449, -70.669], 'Bogota': [4.711, -74.072], 'Lima': [-12.046, -77.043],
  'Sydney': [-33.869, 151.209], 'Melbourne': [-37.814, 144.963], 'Auckland': [-36.849, 174.763], 'Riyadh': [24.713, 46.675],
  'Dubai': [25.205, 55.271], 'Tel Aviv': [32.085, 34.782], 'Cairo': [30.044, 31.236], 'Ulsan': [35.538, 129.311],
  'Cheonan': [36.815, 127.114], 'Kuwait City': [29.376, 47.977], 'Doha': [25.286, 51.534], 'Almaty': [43.238, 76.946],
  'Dhaka': [23.81, 90.413], 'Phnom Penh': [11.556, 104.928], 'Jeddah': [21.543, 39.173],
};

// Capital (or main city) per country, used when a team's location has no known city.
export const COUNTRY_CENTRE = {
  kr: { lat: 37.566, lng: 126.978, city: 'Seoul' }, cn: { lat: 39.904, lng: 116.407, city: 'Beijing' },
  tw: { lat: 25.033, lng: 121.565, city: 'Taipei' }, hk: { lat: 22.319, lng: 114.169, city: 'Hong Kong' },
  vn: { lat: 21.028, lng: 105.854, city: 'Hanoi' }, jp: { lat: 35.676, lng: 139.65, city: 'Tokyo' },
  br: { lat: -15.793, lng: -47.883, city: 'Brasilia' }, tr: { lat: 41.009, lng: 28.978, city: 'Istanbul' },
  de: { lat: 52.52, lng: 13.405, city: 'Berlin' }, fr: { lat: 48.857, lng: 2.352, city: 'Paris' },
  es: { lat: 40.417, lng: -3.704, city: 'Madrid' }, it: { lat: 41.902, lng: 12.496, city: 'Rome' },
  se: { lat: 59.329, lng: 18.069, city: 'Stockholm' }, dk: { lat: 55.676, lng: 12.568, city: 'Copenhagen' },
  fi: { lat: 60.169, lng: 24.938, city: 'Helsinki' }, no: { lat: 59.913, lng: 10.752, city: 'Oslo' },
  nl: { lat: 52.37, lng: 4.895, city: 'Amsterdam' }, be: { lat: 50.85, lng: 4.352, city: 'Brussels' },
  pl: { lat: 52.23, lng: 21.012, city: 'Warsaw' }, ru: { lat: 55.756, lng: 37.617, city: 'Moscow' },
  ua: { lat: 50.45, lng: 30.523, city: 'Kyiv' }, bg: { lat: 42.698, lng: 23.322, city: 'Sofia' },
  ro: { lat: 44.427, lng: 26.103, city: 'Bucharest' }, gr: { lat: 37.984, lng: 23.728, city: 'Athens' },
  pt: { lat: 38.722, lng: -9.139, city: 'Lisbon' }, at: { lat: 48.208, lng: 16.373, city: 'Vienna' },
  ch: { lat: 47.377, lng: 8.541, city: 'Zurich' }, gb: { lat: 51.507, lng: -0.128, city: 'London' },
  ie: { lat: 53.35, lng: -6.26, city: 'Dublin' }, cz: { lat: 50.075, lng: 14.437, city: 'Prague' },
  hu: { lat: 47.498, lng: 19.04, city: 'Budapest' }, rs: { lat: 44.787, lng: 20.457, city: 'Belgrade' },
  us: { lat: 39.5, lng: -98.35, city: 'Los Angeles' }, ca: { lat: 43.653, lng: -79.383, city: 'Toronto' },
  mx: { lat: 19.433, lng: -99.133, city: 'Mexico City' }, ar: { lat: -34.604, lng: -58.382, city: 'Buenos Aires' },
  cl: { lat: -33.449, lng: -70.669, city: 'Santiago' }, au: { lat: -33.869, lng: 151.209, city: 'Sydney' },
  sg: { lat: 1.352, lng: 103.82, city: 'Singapore' }, th: { lat: 13.756, lng: 100.502, city: 'Bangkok' },
  id: { lat: -6.209, lng: 106.846, city: 'Jakarta' }, ph: { lat: 14.6, lng: 120.984, city: 'Manila' },
  my: { lat: 3.139, lng: 101.687, city: 'Kuala Lumpur' }, sa: { lat: 24.713, lng: 46.675, city: 'Riyadh' },
  ae: { lat: 25.205, lng: 55.271, city: 'Dubai' }, eg: { lat: 30.044, lng: 31.236, city: 'Cairo' },
  il: { lat: 32.085, lng: 34.782, city: 'Tel Aviv' }, kz: { lat: 43.238, lng: 76.946, city: 'Almaty' },
  xx: { lat: 0, lng: 0, city: '' },
};

// Alternative names an org is typed as (in addition to former names from Leaguepedia redirects).
export const TEAM_EXTRA = {
  'T1': ['SK Telecom', 'SKT T1', 'SK Telecom T1'],
  'Gen.G': ['Gen G', 'GEN', 'Gen.G Esports', 'Samsung Galaxy'],
  'Dplus KIA': ['DK', 'Dplus', 'DWG KIA', 'Damwon Gaming'],
  'Hanwha Life Esports': ['HLE', 'Hanwha Life'],
  'KT Rolster': ['KT', 'KT Rolster Bullets'],
  'Fnatic': ['FNC'], 'G2 Esports': ['G2'], 'Team Vitality': ['VIT', 'Vitality'], 'Team Liquid': ['TL'],
  'Cloud9': ['C9'], 'Team SoloMid': ['TSM'], 'Evil Geniuses': ['EG'], '100 Thieves': ['100T'],
  'Counter Logic Gaming': ['CLG'], 'FlyQuest': ['FLY'], 'Golden Guardians': ['GG'], 'FunPlus Phoenix': ['FPX'],
  'Invictus Gaming': ['IG'], 'Bilibili Gaming': ['BLG', 'Bilibili'], 'JD Gaming': ['JDG'], 'Top Esports': ['TES'],
  'LNG Esports': ['LNG'], 'Edward Gaming': ['EDG'], 'Royal Never Give Up': ['RNG'], 'Weibo Gaming': ['WBG'],
  'Oh My God': ['OMG'], 'Team WE': ['WE'], 'Rogue': ['RGE'], 'Excel Esports': ['XL'], 'MAD Lions KOI': ['MAD', 'MDL'],
  'Karmine Corp': ['KC'], 'Flash Wolves': ['FW'], 'Saigon Buffalo': ['SGB'], 'GAM Esports': ['GAM'],
  'paiN Gaming': ['PNG'], 'LOUD': ['LLL'], 'Furia': ['FUR'], 'Vivo Keyd Stars': ['VKS'],
};

// Brand colours [background, text] for the best-known orgs. Approximate, hand-picked; anything else uses the default.
// The build raises the text to black or white when a pair is below 4.5:1 contrast.
export const COLOURS = {
  'default': ['#333333', '#FFFFFF'],
  't1': ['#E4002B', '#FFFFFF'], 'gen.g': ['#AA8B56', '#000000'], 'hanwha life esports': ['#F47920', '#000000'],
  'dplus kia': ['#0A2E6B', '#FFFFFF'], 'kt rolster': ['#E30613', '#FFFFFF'], 'samsung galaxy': ['#1428A0', '#FFFFFF'],
  'bilibili gaming': ['#00AEEF', '#000000'], 'jd gaming': ['#D4001A', '#FFFFFF'], 'top esports': ['#1B1B1B', '#F7C600'],
  'weibo gaming': ['#E4002B', '#FFFFFF'], 'lng esports': ['#EF4035', '#FFFFFF'], 'invictus gaming': ['#F8D247', '#000000'],
  'funplus phoenix': ['#FF6600', '#000000'], 'royal never give up': ['#E4002B', '#000000'], 'edward gaming': ['#00A0E9', '#FFFFFF'],
  'suning': ['#0073CF', '#FFFFFF'], 'team we': ['#FFAD0B', '#000000'], 'oh my god': ['#6A2C91', '#FFFFFF'],
  'fnatic': ['#FF5900', '#000000'], 'g2 esports': ['#000000', '#FFFFFF'], 'team vitality': ['#FFD200', '#000000'],
  'team liquid': ['#0A2540', '#FFFFFF'], 'rogue': ['#001F4D', '#FFFFFF'], 'mad lions': ['#000000', '#FFFFFF'],
  'mad lions koi': ['#000000', '#FFFFFF'], 'excel esports': ['#0A59A7', '#FFFFFF'], 'schalke 04': ['#004D9F', '#FFFFFF'],
  'misfits gaming': ['#101820', '#FFFFFF'], 'team heretics': ['#1E1E1E', '#FFFFFF'], 'sk gaming': ['#00AEEF', '#000000'],
  'karmine corp': ['#1F1F1F', '#FFFFFF'], 'cloud9': ['#0C6BC7', '#FFFFFF'], 'team solomid': ['#000000', '#E4002B'],
  'counter logic gaming': ['#1C1C1C', '#FFFFFF'], 'immortals': ['#000000', '#FFFFFF'], '100 thieves': ['#E4002B', '#FFFFFF'],
  'flyquest': ['#7CC242', '#000000'], 'dignitas': ['#000000', '#FFFFFF'], 'evil geniuses': ['#00204E', '#FFFFFF'],
  'golden guardians': ['#A4893A', '#000000'], 'loud': ['#00E38C', '#000000'], 'pain gaming': ['#00A651', '#FFFFFF'],
  'furia': ['#000000', '#FFFFFF'], 'red canids': ['#E31837', '#FFFFFF'], 'saigon buffalo': ['#F7A600', '#000000'],
  'flash wolves': ['#E4002B', '#FFFFFF'], 'gam esports': ['#E4002B', '#FFFFFF'], 'detonation focusme': ['#000000', '#FFFFFF'],
};

// Champion name normalisation beyond the Data Dragon index (keys are lowercase alphanumerics).
export const CHAMP_ALIAS = {
  nunu: 'Nunu & Willump', nunuwillump: 'Nunu & Willump', monkeyking: 'Wukong',
};
