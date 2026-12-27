/* Page behaviour shared by every page. Loaded as a module (deferred), so the
   DOM is parsed when it runs. Everything here is an enhancement: without
   script the pages show every plain explanation, the precise layer opens
   per block, and each interactive figure shows its static fallback. */

const LEVEL_KEY = 'assay-level';
const LEVELS = ['plain', 'precise'];

/* Interactive figures, by the name in data-figure. A fixed table, so no
   module path is ever built from page content. */
const FIGURES = {
  'seed-tree': () => import('./figures/seed-tree.js?v=07a0334f8fae'),
  'identification-round': () => import('./figures/identification-round.js?v=4cb6b9a10e1f'),
  'fiat-shamir': () => import('./figures/fiat-shamir.js?v=48835a13b0e3'),
  'binary-field': () => import('./figures/binary-field.js?v=4fe764389e4c'),
  'kat-record': () => import('./figures/kat-record.js?v=5800357dbee6'),
  'security-level': () => import('./figures/security-level.js?v=7ae9c8d6e4cf'),
};

function storedLevel() {
  try {
    const v = localStorage.getItem(LEVEL_KEY);
    return LEVELS.includes(v) ? v : null;
  } catch {
    return null;
  }
}

/* The reading level opens (precise) or closes (plain) every precise layer.
   A reader can still open or close any one of them by hand afterwards. The
   stylesheet shows the switch once script runs; a page with no precise
   layer has none. */
function setupReadingLevel() {
  const group = document.getElementById('reading-level');
  const layers = document.querySelectorAll('details.precise');
  if (!group) return;
  if (layers.length === 0) { group.hidden = true; return; }
  const buttons = group.querySelectorAll('button[data-level]');
  const apply = (level) => {
    document.documentElement.dataset.level = level;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.level === level));
    for (const d of layers) d.open = level === 'precise';
  };
  for (const b of buttons) {
    b.addEventListener('click', () => {
      try { localStorage.setItem(LEVEL_KEY, b.dataset.level); } catch { /* keep it for this page */ }
      apply(b.dataset.level);
    });
  }
  apply(storedLevel() ?? 'plain');
}

/* Tabs: a [data-tabs] section shows one [data-pane] at a time (a story's
   acts), chosen by its [data-tab] buttons. Without script all show. */
function showPane(pane) {
  const tabs = pane.closest('[data-tabs]');
  for (const p of tabs.querySelectorAll('[data-pane]')) p.classList.toggle('is-current', p === pane);
  for (const b of tabs.querySelectorAll('[data-tab]')) b.setAttribute('aria-pressed', String(b.dataset.tab === pane.id));
}
function setupTabs() {
  for (const b of document.querySelectorAll('[data-tabs] [data-tab]')) {
    b.addEventListener('click', () => showPane(document.getElementById(b.dataset.tab)));
  }
}

/* The anatomy's chooser draws the parameter set picked, in the element it
   names; the code that draws loads when first needed. */
function setupAnatomy() {
  for (const select of document.querySelectorAll('select[data-anatomy-for]')) {
    const apply = () => import('./anatomy.js?v=788beedc6474')
      .then((m) => m.draw(document.getElementById(select.dataset.anatomyFor), select.selectedIndex))
      .catch((error) => console.error('the anatomy failed to draw', error));
    select.addEventListener('change', apply);
    if (select.selectedIndex > 0) apply(); // a choice the browser restored
  }
}

/* A link into something closed opens it, so a deep link lands on text the
   reader can see: the pane the target is in, every layer around it, and,
   when the target is a block's card, the card itself. */
function reveal(id) {
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  const pane = target.closest('[data-tabs] [data-pane]');
  const hidden = pane && !pane.classList.contains('is-current');
  if (hidden) showPane(pane);
  let opened = Boolean(hidden);
  for (let d = target.closest('details'); d; d = d.parentElement?.closest('details')) { opened ||= !d.open; d.open = true; }
  const fold = target.matches('.map-block') ? target.querySelector('.block-fold') : null;
  if (fold) fold.open = true;
  // The browser scrolled before anything opened: go to the target again.
  if (opened) target.scrollIntoView({ block: 'start', behavior: 'instant' });
  if (hidden && target === pane) pane.querySelector('h3')?.focus({ preventScroll: true });
}
const revealHash = () => reveal(decodeURIComponent(location.hash.slice(1)));

/* A map (how a scheme's blocks fit together) gains focus and keyboard
   movement; without it, the map's boxes are links to the blocks. */
async function mountMap() {
  const section = document.querySelector('[data-map]');
  if (!section) return;
  try {
    (await import('./map.js?v=60448d09fc79')).mount(section);
  } catch (error) {
    // No line of the map would ever show: read as without script.
    document.documentElement.classList.remove('js');
    console.error('the map failed to mount', error);
  }
}

/* Runs once every layer around an element is open: at once if they are,
   else when the reader (or the reading level, or a link) opens the last. */
function whenShown(element, run) {
  const layers = [];
  for (let d = element.closest('details'); d; d = d.parentElement?.closest('details')) layers.push(d);
  const shown = () => layers.every((d) => d.open);
  if (shown()) { run(); return; }
  const onToggle = () => {
    if (!shown()) return;
    for (const d of layers) d.removeEventListener('toggle', onToggle);
    run();
  };
  for (const d of layers) d.addEventListener('toggle', onToggle);
}

/* A figure's module loads when its layer first opens, so a page loads only
   the figures a reader can see (scripts/test/weight.test.mjs budgets it). */
function mountFigures() {
  for (const figure of document.querySelectorAll('[data-figure]')) {
    const load = FIGURES[figure.dataset.figure];
    if (!load) continue;
    whenShown(figure, async () => {
      try {
        (await load()).mount(figure);
      } catch (error) {
        // The static fallback stays; say so to the console, not the reader.
        console.error(`figure ${figure.dataset.figure} failed to mount`, error);
      }
    });
  }
}

setupReadingLevel();
setupTabs();
setupAnatomy();
revealHash();
window.addEventListener('hashchange', revealHash);
// A link to the place the address already names changes no hash.
document.addEventListener('click', (event) => {
  const link = event.target.closest?.('a[href^="#"]');
  if (link && link.getAttribute('href') === location.hash) reveal(decodeURIComponent(location.hash.slice(1)));
});
mountFigures();
mountMap();
