// Light or dark, decided before the first paint. This is an ordinary script in the
// page's <head>, not a module, because modules run after the page is first drawn
// and a dark-mode user would get a flash of white on every start.
// See docs/app-shell/look-and-feel.md.
(function () {
  var PREFS_KEY = 'thing-tracker.prefs'; // the same store as js/prefs.js
  var root = document.documentElement;
  var device = window.matchMedia('(prefers-color-scheme: dark)');

  /** 'auto' (follow the device), 'light' or 'dark' */
  function choice() {
    try {
      var theme = (JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {}).theme;
      return theme === 'light' || theme === 'dark' ? theme : 'auto';
    } catch (error) {
      return 'auto';
    }
  }

  function apply() {
    var chosen = choice();
    root.dataset.theme = chosen === 'auto' ? (device.matches ? 'dark' : 'light') : chosen;
    // The phone's status bar takes the page colour, whichever look is showing.
    var bar = document.querySelector('meta[name="theme-color"]');
    var page = getComputedStyle(root).getPropertyValue('--page').trim();
    if (bar && page) bar.content = page;
  }

  apply();
  device.addEventListener('change', apply);
  // Another tab or window changed the choice.
  window.addEventListener('storage', apply);
  // The More screen changed it in this one.
  window.addEventListener('thing-tracker-theme', apply);
})();
