/* One-time move of the old Daily Games choices (localStorage dg.lang, dg.theme) to the Hub's shared preferences (kit/prefs.js).
   A stored choice is saved through the kit only when the player has no Hub preference yet; the dg.* key is removed in every
   case. Blocked storage (private mode, disabled cookies) is ignored: this function never throws.
   Node-importable: every browser global is read inside the function, and the defaults can be replaced in tests. */
import { LANG_KEY, THEME_KEY, readPrefsCookie, setLang as kitSetLang, setTheme as kitSetTheme, validLang, validTheme } from '../../vendor/hub-kit/prefs.js';

const LEGACY = [
  { name: 'lang', legacyKey: 'dg.lang', hubKey: LANG_KEY, valid: validLang },
  { name: 'theme', legacyKey: 'dg.theme', hubKey: THEME_KEY, valid: validTheme },
];

function browserStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; } // reading the property itself can throw when blocked
}

function browserCookiePrefs() {
  try { return readPrefsCookie(globalThis.document); } catch { return {}; }
}

/* Returns the values moved, e.g. { lang: 'fr' } ({} when nothing moved). */
export function migratePrefs({
  storage = browserStorage(),
  cookiePrefs = browserCookiePrefs(),
  setLang = kitSetLang,
  setTheme = kitSetTheme,
} = {}) {
  const moved = {};
  const apply = { lang: setLang, theme: setTheme };
  for (const { name, legacyKey, hubKey, valid } of LEGACY) {
    try {
      const legacy = valid(storage?.getItem(legacyKey) ?? null);
      if (legacy && !hubPreference(storage, cookiePrefs, name, hubKey, valid)) {
        apply[name](legacy);
        moved[name] = legacy;
      }
      storage?.removeItem(legacyKey);
    } catch {
      /* storage blocked or full: nothing to move */
    }
  }
  return moved;
}

/* True when the Hub already stores a valid choice for `name` (cookie hub_prefs first, then localStorage). */
function hubPreference(storage, cookiePrefs, name, hubKey, valid) {
  if (cookiePrefs?.[name]) return true;
  try { return Boolean(valid(storage?.getItem(hubKey) ?? null)); } catch { return false; }
}
