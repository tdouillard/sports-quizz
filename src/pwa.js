/* Offline mode and installation. CONTRACT (stub): the real implementation replaces this file and keeps these exports.
   state: { supported, enabled, status: 'off'|'downloading'|'ready'|'error', done, total, installed, canInstall, ios } */
const state = { supported: false, enabled: false, status: 'off', done: 0, total: 0, installed: false, canInstall: false, ios: false };

/** Starts once per page (called by the top bar). */
export function initPwa() {}
/** A copy of the state. */
export function getPwaState() { return { ...state }; }
/** Calls cb(state) after every change. Returns the function that stops it. */
export function onPwaChange(cb) { void cb; return () => {}; }
/** The player's switch: saves the choice, then downloads or deletes the offline files. */
export async function setOffline(on) { void on; }
/** Downloads the files that are still missing, after an error. */
export async function retryOffline() {}
/** Opens the browser's install dialog (only when state.canInstall). */
export async function promptInstall() {}
