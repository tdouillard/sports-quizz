/* en / fr / de, like the Hub. Each game registers its own strings with addStrings(); shared strings are below.
   Localised data values are objects { en, fr, de } read with tx(). The language is the Hub's shared preference
   (vendor/hub-kit/prefs.js), read once and cached: t() runs for every string, and the kit re-reads the cookie each time. */
import { getLang as kitGetLang, setLang as kitSetLang, setTheme as kitSetTheme, LANGS } from '../../vendor/hub-kit/prefs.js';
import { migratePrefs } from './prefs-migrate.js';

const STRINGS = { en: {}, fr: {}, de: {} };

let lang = null;      // the cached language, set on the first read
let migrated = false; // the old dg.* choices move to the Hub's keys once, before the first read

function ensureMigrated() {
  if (migrated) return;
  migrated = true;
  migratePrefs({ setLang: kitSetLang, setTheme: kitSetTheme });
}

export function getLang() {
  if (lang === null) {
    ensureMigrated();
    lang = kitGetLang();
  }
  return lang;
}
export function setLang(value) {
  ensureMigrated();
  lang = kitSetLang(value);
  if (globalThis.document) document.documentElement.lang = lang;
  return lang;
}
export const LANGUAGES = LANGS;

export function addStrings(table) {
  for (const lang of LANGS) Object.assign(STRINGS[lang], table[lang] || {});
}

/** t('key', { n: 3 }) → string with {n} replaced. Falls back to English, then the key. */
export function t(key, vars) {
  const lang = getLang();
  let s = STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
  return s;
}

/** Localised value: tx({ en: 'Year', fr: 'Année' }) or a plain string. */
export function tx(value) {
  if (value == null || typeof value !== 'object') return value ?? '';
  const lang = getLang();
  return value[lang] ?? value.en ?? Object.values(value)[0] ?? '';
}

/** Fills [data-i18n="key"] (textContent) and [data-i18n-attr="attr:key"] under root. */
export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-attr]').forEach((el) => {
    const [attr, key] = el.dataset.i18nAttr.split(':');
    el.setAttribute(attr, t(key));
  });
}

addStrings({
  en: {
    brand: 'Daily Games', home: 'All games', daily: 'Daily', practice: 'Practice', weekly: 'Weekly',
    newPuzzle: 'New puzzle', play: 'Play', playAgain: 'Play again', share: 'Copy result', copied: 'Copied to clipboard',
    nextIn: 'Next daily puzzle in {time}', giveUp: 'Give up', reveal: 'Reveal', check: 'Check', submit: 'Submit',
    guess: 'Guess', guessesLeft: '{n} guesses left', won: 'Well played!', lost: 'Not this time',
    answerWas: 'The answer was {answer}', streak: '{n}-day streak', played: 'Played', winRate: 'Win %',
    currentStreak: 'Streak', maxStreak: 'Best streak', stats: 'Statistics', close: 'Close',
    search: 'Search a name…', noResults: 'No match', alreadyGuessed: 'Already tried',
    theme: 'Switch theme', lang: 'Language', sport: 'Sport', mode: 'Mode', loading: 'Loading…',
    loadError: 'Could not load the data. Try again.', retry: 'Retry', solved: 'Solved',
    inProgress: 'In progress', failed: 'Failed', today: 'Today', practiceNote: 'Practice puzzles do not count in your stats.',
    credits: 'Data: Wikidata (CC0), Leaguepedia (CC BY-SA), Riot Data Dragon. Photos: Wikimedia Commons (public domain, CC0). Not affiliated with any league or club.',
    gamesLeft: 'games left today', allDone: 'All done!', minutes: '~{n} min', newGame: 'New', allSports: 'All sports',
    moodNba: 'Tip-off', moodFootball: 'Kick-off', moodOlympics: 'On your marks', moodLol: 'Welcome to the Rift', playNext: 'Play next',
  },
  fr: {
    brand: 'Jeux du jour', home: 'Tous les jeux', daily: 'Du jour', practice: 'Entraînement', weekly: 'Hebdo',
    newPuzzle: 'Nouvelle partie', play: 'Jouer', playAgain: 'Rejouer', share: 'Copier le résultat', copied: 'Copié',
    nextIn: 'Prochaine grille du jour dans {time}', giveUp: 'Abandonner', reveal: 'Révéler', check: 'Vérifier', submit: 'Valider',
    guess: 'Proposer', guessesLeft: 'Encore {n} essais', won: 'Bien joué !', lost: 'Pas cette fois',
    answerWas: 'La réponse était {answer}', streak: 'Série de {n} jours', played: 'Parties', winRate: '% victoires',
    currentStreak: 'Série', maxStreak: 'Meilleure série', stats: 'Statistiques', close: 'Fermer',
    search: 'Chercher un nom…', noResults: 'Aucun résultat', alreadyGuessed: 'Déjà proposé',
    theme: 'Changer de thème', lang: 'Langue', sport: 'Sport', mode: 'Mode', loading: 'Chargement…',
    loadError: 'Impossible de charger les données. Réessayez.', retry: 'Réessayer', solved: 'Réussi',
    inProgress: 'En cours', failed: 'Raté', today: 'Aujourd’hui', practiceNote: 'Les parties d’entraînement ne comptent pas dans vos statistiques.',
    credits: 'Données : Wikidata (CC0), Leaguepedia (CC BY-SA), Riot Data Dragon. Photos : Wikimedia Commons (domaine public, CC0). Sans lien avec une ligue ou un club.',
    gamesLeft: 'parties restantes aujourd’hui', allDone: 'Tout est fait !', minutes: '~{n} min', newGame: 'Nouveau', allSports: 'Tous les sports',
    moodNba: 'Saut entre deux', moodFootball: 'Coup d’envoi', moodOlympics: 'À vos marques', moodLol: 'Bienvenue sur la Faille', playNext: 'Jouer ensuite',
  },
  de: {
    brand: 'Tagesspiele', home: 'Alle Spiele', daily: 'Täglich', practice: 'Training', weekly: 'Wöchentlich',
    newPuzzle: 'Neues Rätsel', play: 'Spielen', playAgain: 'Nochmal', share: 'Ergebnis kopieren', copied: 'Kopiert',
    nextIn: 'Nächstes Tagesrätsel in {time}', giveUp: 'Aufgeben', reveal: 'Aufdecken', check: 'Prüfen', submit: 'Bestätigen',
    guess: 'Raten', guessesLeft: 'Noch {n} Versuche', won: 'Gut gespielt!', lost: 'Diesmal nicht',
    answerWas: 'Die Antwort war {answer}', streak: '{n} Tage in Folge', played: 'Gespielt', winRate: 'Siege %',
    currentStreak: 'Serie', maxStreak: 'Beste Serie', stats: 'Statistik', close: 'Schließen',
    search: 'Namen suchen…', noResults: 'Kein Treffer', alreadyGuessed: 'Schon versucht',
    theme: 'Design wechseln', lang: 'Sprache', sport: 'Sport', mode: 'Modus', loading: 'Wird geladen…',
    loadError: 'Daten konnten nicht geladen werden.', retry: 'Erneut versuchen', solved: 'Gelöst',
    inProgress: 'Läuft', failed: 'Verloren', today: 'Heute', practiceNote: 'Trainingsrätsel zählen nicht für die Statistik.',
    credits: 'Daten: Wikidata (CC0), Leaguepedia (CC BY-SA), Riot Data Dragon. Fotos: Wikimedia Commons (Public Domain, CC0). Keine Verbindung zu Ligen oder Vereinen.',
    gamesLeft: 'Spiele heute übrig', allDone: 'Alles geschafft!', minutes: '~{n} Min.', newGame: 'Neu', allSports: 'Alle Sportarten',
    moodNba: 'Sprungball', moodFootball: 'Anstoß', moodOlympics: 'Auf die Plätze', moodLol: 'Willkommen auf der Rift', playNext: 'Als Nächstes spielen',
  },
});
