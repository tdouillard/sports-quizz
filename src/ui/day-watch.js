/* Watches the day while a daily puzzle stays open: a tab left open past UTC midnight, or a phone woken the next day.
   The puzzle in progress is never replaced here: bootGame shows a notice and the player chooses. */
import { addStrings } from '../engine/i18n.js';
import { todayKey } from '../engine/seed.js';

addStrings({
  en: { 'newDay.text': 'A new daily puzzle is ready.', 'newDay.action': 'Play it' },
  fr: { 'newDay.text': 'Un nouveau jeu du jour est prêt.', 'newDay.action': 'Y jouer' },
  de: { 'newDay.text': 'Ein neues Tagesrätsel ist bereit.', 'newDay.action': 'Jetzt spielen' },
});

export const WATCH_MS = 60000;

/** Pure: true when the key of the puzzle in progress is no longer the current one (day or week). */
export function keyChanged(startedKey, currentKey) {
  return startedKey !== currentKey;
}

/**
 * Calls onNewDay once, as soon as currentKey() differs from dateKey. Checks on visibilitychange (when visible),
 * on pageshow and every 60 s. Returns stop(), which removes every listener and the timer; it also stops itself
 * after onNewDay. `currentKey` defaults to the UTC day; weekly games pass weekKey.
 * `env` injects { document, window, setInterval, clearInterval } (tests); it defaults to the browser globals.
 */
export function watchDay({ dateKey, currentKey = todayKey, onNewDay, env = {} }) {
  const doc = env.document ?? globalThis.document;
  const win = env.window ?? globalThis.window;
  const setTimer = env.setInterval ?? setInterval;
  const clearTimer = env.clearInterval ?? clearInterval;
  let stopped = false;
  let timer = null;

  function stop() {
    if (stopped) return;
    stopped = true;
    doc.removeEventListener('visibilitychange', onVisible);
    win.removeEventListener('pageshow', check);
    clearTimer(timer);
  }
  function check() {
    if (stopped || !keyChanged(dateKey, currentKey())) return;
    stop();
    onNewDay();
  }
  function onVisible() {
    if (doc.visibilityState === 'visible') check();
  }

  doc.addEventListener('visibilitychange', onVisible);
  win.addEventListener('pageshow', check);
  timer = setTimer(check, WATCH_MS);
  return stop;
}
