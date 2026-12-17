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
  'fiat-shamir': () => import('./figures/fiat-shamir.js?v=2c495d208f68'),
  'binary-field': () => import('./figures/binary-field.js?v=4fe764389e4c'),
  'kat-record': () => import('./figures/kat-record.js?v=5800357dbee6'),
  'security-level': () => import('./figures/security-level.js?v=564093929f53'),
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
   A reader can still open or close any one of them by hand afterwards. */
function setupReadingLevel() {
  const group = document.getElementById('reading-level');
  const layers = document.querySelectorAll('details.precise');
  if (!group || layers.length === 0) return;
  group.hidden = false;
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

/* A link into closed layers opens every one around its target, so a deep
   link lands on text the reader can see. */
function openTargetLayer() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id) return;
  const target = document.getElementById(id);
  for (let d = target?.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
}

/* A map (schemes drawn as their building blocks) gains focus and keyboard
   movement; without it, the map's boxes are links to the blocks. */
async function mountMap() {
  const section = document.querySelector('[data-map]');
  if (!section) return;
  try {
    (await import('./map.js?v=adb2ad1dba0c')).mount(section);
  } catch (error) {
    // Without its script the map's panel would stay hidden: show every
    // block again, as the page reads without script.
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
openTargetLayer();
window.addEventListener('hashchange', openTargetLayer);
mountFigures();
mountMap();
