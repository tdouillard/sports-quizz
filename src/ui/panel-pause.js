/* Stops the clock of a timed game while the "What's new" panel is open. The kit puts the class `hub-changelog-open` on <html>
   for as long as the panel is there, however it closes. The game is hidden meanwhile (styles: .is-paused): the clock is
   stopped, so the board must not be readable behind the panel. */
const OPEN_CLASS = 'hub-changelog-open';

/**
 * Calls onPause() when the panel opens and onResume() when it closes. A game mounted under an open panel starts paused:
 * it gets no onPause(), it asks active() before it starts its clock.
 * `env` injects { html, MutationObserver } (tests); it defaults to the browser globals.
 * Returns { active(), stop() }; call stop() in the game's cleanup.
 */
export function pauseWithPanel({ root, onPause, onResume, env = {} }) {
  const html = env.html ?? document.documentElement;
  const Observer = env.MutationObserver ?? MutationObserver;
  let paused = html.classList.contains(OPEN_CLASS);
  root.classList.toggle('is-paused', paused);

  const observer = new Observer(() => {
    const open = html.classList.contains(OPEN_CLASS);
    if (open === paused) return;
    paused = open;
    root.classList.toggle('is-paused', paused);
    if (paused) onPause();
    else onResume();
  });
  observer.observe(html, { attributes: true, attributeFilter: ['class'] });

  return {
    active: () => paused,
    stop() {
      observer.disconnect();
      root.classList.remove('is-paused');
    },
  };
}
