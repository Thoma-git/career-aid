// Runs before the first paint, as a plain script the CSP allows ('self'): sets the dark class from
// the stored choice or the OS, so the window never flashes the wrong theme. src/lib/theme.ts
// keeps it up to date afterwards and shares the storage key (its test checks that).
(function () {
  var choice = null;
  try {
    choice = window.localStorage.getItem('career-aid.theme');
  } catch {
    // Storage unavailable: follow the OS.
  }
  var dark =
    choice === 'dark' ||
    (choice !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
})();
