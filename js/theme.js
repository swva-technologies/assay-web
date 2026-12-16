/* Theme: a classic script loaded synchronously in <head>, so the first paint
   already carries the theme (adapted from the seLe4n site's theme-init.js).
   It follows the system until the visitor chooses, and never stores the
   system's value. Without script, css/assay.css follows prefers-color-scheme
   on its own. The theme and the reading level are the only things this app
   keeps between visits. */
(function () {
  'use strict';
  var KEY = 'assay-theme';
  var root = document.documentElement;
  var COLORS = { light: '#fbfaf7', dark: '#111318' };

  function saved() {
    var v = null;
    try { v = localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
    return v === 'light' || v === 'dark' ? v : null;
  }
  function systemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function apply(theme) {
    root.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', COLORS[theme]);
    var button = document.getElementById('theme-toggle');
    if (button) button.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
  }

  apply(saved() || systemTheme());
  // Module scripts will run (js/map.js among them): the map's panel shows
  // only the selected block from the first paint, instead of listing every
  // block until js/map.js loads and then hiding them, which moved the page.
  if ('noModule' in document.createElement('script')) {
    root.classList.add('js');
    // A script that fails to load (the app, the map, an import of theirs)
    // takes the mark back, so the page reads as it does without script.
    window.addEventListener('error', function (e) {
      if (e.target && e.target.tagName === 'SCRIPT') root.classList.remove('js');
    }, true);
  }

  function wire() {
    apply(root.getAttribute('data-theme'));
    var button = document.getElementById('theme-toggle');
    if (button) {
      button.hidden = false;
      button.addEventListener('click', function () {
        var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem(KEY, next); } catch (e) { /* lasts this page */ }
        apply(next);
      });
    }
    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      var onChange = function (e) { if (!saved()) apply(e.matches ? 'dark' : 'light'); };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
