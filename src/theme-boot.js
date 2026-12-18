/* Loaded synchronously in <head> before the stylesheets: sets data-theme before the first paint (no light flash).
   Order: localStorage dg.theme, then the device preference, else light. Classic script: the CSP forbids inline scripts. */
(function () {
  var theme = null;
  try { theme = localStorage.getItem('dg.theme'); } catch (e) { /* blocked */ }
  if (theme !== 'light' && theme !== 'dark') {
    try { theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch (e) { theme = 'light'; }
  }
  document.documentElement.setAttribute('data-theme', theme);
})();
