/* Settings menu of the top bar: a gear button that opens a Pebble popover (pb-menu). It holds the language and theme (the
   Hub's shared preferences), and offline mode and install when the browser allows them, then the app version, which opens
   the "What's new" panel (<hub-changelog>, the kit's element in vendor/hub-kit/elements/).
   The home page rebuilds the top bar on every render, so nothing is listened to while the menu is closed: the document
   listeners and the pwa subscription exist only while it is open. */
import { el } from './dom.js';
import { paintIcons } from '../icons.js';
import { addStrings, t, getLang, setLang, LANGUAGES } from '../engine/i18n.js';
import { getTheme, setTheme } from '../../vendor/hub-kit/prefs.js';
import { getPwaState, onPwaChange, promptInstall, retryOffline, setOffline } from '../pwa.js';
import { VERSION } from '../version.js';
import { HubChangelog } from '../../vendor/hub-kit/elements/changelog.js';

if (globalThis.customElements && !customElements.get('hub-changelog')) customElements.define('hub-changelog', HubChangelog);
/* The CHANGELOG.md at the site root, whatever page this module runs for (/ or /play/<game>/). */
const CHANGELOG_URL = new URL('../../CHANGELOG.md', import.meta.url).href;
/* The panel covers the page: while it is open, its keys are for the panel only, so a game's key handlers (window listeners)
   do not play under it. Escape is still handled by the panel itself, on the same element. */
window.addEventListener('keydown', (event) => {
  if (document.querySelector('.hub-changelog-backdrop')) event.stopPropagation();
}, true);
/* The panel is in <body>, outside this menu: a click or a focus there is not "outside" for the menu while it is open. A click
   is judged by the path it took when it started: the panel re-renders its own buttons, so the target may be detached by now. */
const inChangelog = (node) => Boolean(node?.closest?.('.hub-changelog-backdrop'));
const clickedInChangelog = (event) => event.composedPath().some((node) => node.classList?.contains?.('hub-changelog-backdrop'));

addStrings({
  en: {
    'menu.open': 'Settings', 'menu.theme': 'Theme', 'menu.light': 'Light', 'menu.dark': 'Dark',
    'menu.offline': 'Offline mode', 'menu.offlineHint': 'Play every game without internet. Uses about 14 MB.',
    'menu.offlineDownloading': 'Downloading… {done}/{total}', 'menu.offlineReady': 'Ready offline.', 'menu.offlineError': 'Download failed.',
    'menu.offlineConfirm': 'You are offline. If you turn off offline mode, the app will not open again until you are back online. Your stats are kept. Turn it off anyway?',
    'menu.install': 'Install the app', 'menu.installIos': 'To install: Share, then Add to Home Screen.',
  },
  fr: {
    'menu.open': 'Réglages', 'menu.theme': 'Thème', 'menu.light': 'Clair', 'menu.dark': 'Sombre',
    'menu.offline': 'Mode hors ligne', 'menu.offlineHint': 'Jouez à tous les jeux sans connexion. Environ 14\u00a0Mo.',
    'menu.offlineDownloading': 'Téléchargement… {done}/{total}', 'menu.offlineReady': 'Disponible hors ligne.', 'menu.offlineError': 'Échec du téléchargement.',
    'menu.offlineConfirm': 'Vous êtes hors connexion. Si vous désactivez le mode hors ligne, l’application ne s’ouvrira plus tant que vous ne serez pas reconnecté. Vos statistiques sont conservées. Désactiver quand même\u00a0?',
    'menu.install': 'Installer l’application', 'menu.installIos': 'Pour installer\u00a0: touchez Partager, puis «\u00a0Sur l’écran d’accueil\u00a0».',
  },
  de: {
    'menu.open': 'Einstellungen', 'menu.theme': 'Design', 'menu.light': 'Hell', 'menu.dark': 'Dunkel',
    'menu.offline': 'Offline-Modus', 'menu.offlineHint': 'Alle Spiele ohne Internet spielen. Benötigt etwa 14 MB.',
    'menu.offlineDownloading': 'Wird heruntergeladen… {done}/{total}', 'menu.offlineReady': 'Offline verfügbar.', 'menu.offlineError': 'Download fehlgeschlagen.',
    'menu.offlineConfirm': 'Sie sind offline. Wenn Sie den Offline-Modus ausschalten, lässt sich die App erst wieder öffnen, wenn Sie online sind. Ihre Statistiken bleiben erhalten. Trotzdem ausschalten?',
    'menu.install': 'App installieren', 'menu.installIos': 'Zum Installieren: „Teilen“ tippen, dann „Zum Home-Bildschirm“.',
  },
});

const LANG_NAMES = { en: 'English', fr: 'Français', de: 'Deutsch' };
const THEMES = ['light', 'dark'];
let menuCount = 0;

/* A failed action must not leave an unhandled rejection; the pwa status line shows the error. */
async function attempt(action) {
  try { await action(); } catch (err) { console.error(err); }
}

function offlineMessage(s) {
  if (s.status === 'downloading') return t('menu.offlineDownloading', { done: s.done, total: s.total });
  if (s.status === 'ready') return t('menu.offlineReady');
  if (s.status === 'error') return t('menu.offlineError');
  return '';
}

/* The offline row. Built once; its parts are updated in place, so focus stays where it is. */
function buildOffline(id) {
  const labelId = `${id}-offline`;
  const hintId = `${id}-offline-hint`;
  const live = el('span', { class: 'sr-only', role: 'status' });
  const visual = el('span', { class: 'pb-menu__status-text', 'aria-hidden': 'true' });
  const retry = el('button', { class: 'pb-btn pb-btn--sm', type: 'button', hidden: true, onclick: () => attempt(() => retryOffline()) }, t('retry'));
  const statusLine = el('div', { class: 'pb-menu__status', hidden: true }, visual, retry);
  let shownStatus = null;

  const onSwitch = () => attempt(async () => {
    const s = getPwaState();
    // Turning offline mode off while the device is offline would lock the player out until the connection is back.
    if (s.enabled && globalThis.navigator?.onLine === false && !window.confirm(t('menu.offlineConfirm'))) return;
    await setOffline(!s.enabled);
  });
  const switchBtn = el('button', {
    class: 'pb-switch', type: 'button', role: 'switch', 'aria-checked': 'false', 'aria-labelledby': labelId, 'aria-describedby': hintId, onclick: onSwitch,
  });

  const section = el('div', { class: 'pb-menu__section' },
    el('div', { class: 'pb-setting' },
      el('div', {},
        el('span', { class: 'pb-setting__label', id: labelId }, t('menu.offline')),
        el('span', { class: 'pb-setting__hint', id: hintId }, t('menu.offlineHint'))),
      el('div', { class: 'pb-setting__control' }, switchBtn)),
    statusLine, live);

  /* The live region is updated only when the status changes, never on each progress tick (that would be spam). */
  function paint(s, announce) {
    const message = offlineMessage(s);
    switchBtn.setAttribute('aria-checked', String(Boolean(s.enabled)));
    visual.textContent = message;
    statusLine.hidden = !message;
    retry.hidden = s.status !== 'error';
    if (s.status !== shownStatus) {
      shownStatus = s.status;
      if (announce) live.textContent = message;
    }
  }
  function reset() { live.textContent = ''; }

  return { section, paint, reset };
}

/* The install row: a button when the browser can show its install dialog, else a hint for iOS Safari. */
function buildInstall() {
  const button = el('button', { class: 'pb-btn pb-btn--primary', type: 'button', hidden: true, onclick: () => attempt(() => promptInstall()) }, t('menu.install'));
  const hint = el('p', { class: 'hint', hidden: true }, t('menu.installIos'));
  const section = el('div', { class: 'pb-menu__section', hidden: true }, button, hint);
  function paint(s) {
    button.hidden = !s.canInstall;
    hint.hidden = Boolean(s.canInstall) || !(s.ios && !s.installed);
    section.hidden = button.hidden && hint.hidden;
  }
  return { section, paint };
}

/* The gear button and its popover. Returns the .pb-menu-wrap to put in the top bar. */
export function createMenu() {
  const id = `settings-menu-${++menuCount}`;
  const pwa = getPwaState();
  const offline = pwa.supported ? buildOffline(id) : null;
  const install = buildInstall();
  install.paint(pwa);
  if (offline) offline.paint(pwa, false);

  const wrap = el('div', { class: 'pb-menu-wrap' });
  const gear = el('button', {
    class: 'btn btn--icon', type: 'button', 'aria-label': t('menu.open'), 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-controls': id,
  }, el('span', { 'data-icon': 'settings' }));
  paintIcons(gear);

  const langId = `${id}-lang`;
  const langButtons = LANGUAGES.map((code) => el('button', {
    type: 'button', lang: code, 'aria-pressed': String(code === getLang()), onclick: () => chooseLang(code),
  }, LANG_NAMES[code]));
  function chooseLang(code) {
    if (code === getLang()) return;
    setLang(code);
    location.reload();
  }

  const themeId = `${id}-theme`;
  const themeButtons = THEMES.map((theme) => el('button', {
    type: 'button', 'data-theme-value': theme, 'aria-pressed': String(theme === getTheme()), onclick: () => chooseTheme(theme),
  }, t(`menu.${theme}`)));
  function chooseTheme(theme) {
    setTheme(theme); // applied at once; the kit saves it for the Hub and the other apps too
    for (const b of themeButtons) b.setAttribute('aria-pressed', String(b.dataset.themeValue === theme));
  }

  const changelog = el('hub-changelog', { version: VERSION, 'app-id': 'sports-quizz', src: CHANGELOG_URL, langs: 'fr de' });

  const panel = el('div', { class: 'pb-menu', id, hidden: true },
    el('div', { class: 'pb-menu__group', role: 'group', 'aria-labelledby': langId },
      el('span', { class: 'pb-menu__label', id: langId }, t('lang')),
      el('div', { class: 'pb-seg' }, langButtons)),
    el('div', { class: 'pb-menu__group', role: 'group', 'aria-labelledby': themeId },
      el('span', { class: 'pb-menu__label', id: themeId }, t('menu.theme')),
      el('div', { class: 'pb-seg' }, themeButtons)),
    offline ? offline.section : null,
    install.section,
    el('div', { class: 'pb-menu__version' }, changelog));

  let open = false;
  let stopPwa = null;

  function onDocumentClick(event) {
    if (!wrap.contains(event.target) && !clickedInChangelog(event)) setOpen(false);
  }
  function onDocumentKey(event) {
    if (event.key === 'Escape') { setOpen(false); gear.focus(); }
  }
  function onPwaUpdate(s) {
    if (!wrap.isConnected) { setOpen(false); return; } // the top bar was rebuilt: drop the subscription
    install.paint(s);
    if (offline) offline.paint(s, true);
  }

  function setOpen(next) {
    if (next === open) return;
    open = next;
    gear.setAttribute('aria-expanded', String(next));
    panel.hidden = !next;
    if (next) {
      document.addEventListener('click', onDocumentClick);
      document.addEventListener('keydown', onDocumentKey);
      const s = getPwaState();
      install.paint(s);
      if (offline) { offline.reset(); offline.paint(s, false); }
      stopPwa = onPwaChange(onPwaUpdate);
      langButtons[0].focus();
    } else {
      document.removeEventListener('click', onDocumentClick);
      document.removeEventListener('keydown', onDocumentKey);
      stopPwa?.();
      stopPwa = null;
    }
  }

  gear.addEventListener('click', () => setOpen(!open));
  // Focus that leaves the menu closes it. A null relatedTarget (a click on plain text in the panel) does not.
  wrap.addEventListener('focusout', (event) => {
    const next = event.relatedTarget;
    if (open && next && !wrap.contains(next) && !inChangelog(next)) setOpen(false);
  });
  // Closing the panel (Escape, the close button, a click outside it) puts the focus back on its line, inside this menu,
  // which stays open: the kit does that itself before it dispatches hub-changelog-close.

  wrap.append(gear, panel);
  return wrap;
}
