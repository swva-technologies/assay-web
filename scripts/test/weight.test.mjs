/* Weight budgets (plan §6, R8): what a page loads before anyone clicks, and
   how large each built page and the stylesheet are.
   Every page loads js/theme.js and js/app.js; a page with a map also loads
   js/map.js. Each counts with the modules it imports statically; the
   figures' modules load only when their layer opens, and are budgeted on
   their own. Sizes are bytes as served (no compression), so a budget is
   only ever tightened by minifying, which this site does not do. A page's
   budget is on its bytes as served and on its bytes compressed (gzip, as
   the host sends it). */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

const ROOT = new URL('../../', import.meta.url).pathname;

/** A module and the modules it imports statically (not `import()`), once each. */
async function closure(path, seen = new Map()) {
  if (seen.has(path)) return seen;
  const text = await readFile(join(ROOT, path), 'utf8');
  seen.set(path, Buffer.byteLength(text));
  for (const [, spec] of text.matchAll(/^\s*(?:import|export)\s[^;]*?\bfrom\s+'(\.[^'?]+)(?:\?[^']*)?'/gm)) {
    await closure(normalize(join(dirname(path), spec)), seen);
  }
  for (const [, spec] of text.matchAll(/^\s*import\s+'(\.[^'?]+)(?:\?[^']*)?'/gm)) {
    await closure(normalize(join(dirname(path), spec)), seen);
  }
  return seen;
}
const total = (m) => [...m.values()].reduce((a, b) => a + b, 0);
const KiB = 1024;

export const BUDGETS = {
  // Every page's own scripts: theme, app and the map's focus.
  chrome: 16 * KiB,
  // Before any click, on any page: those, and the figures shown with no
  // layer around them (a concept page shows its figure from the start).
  firstLoad: 32 * KiB,
  // The map's focus with its logic.
  map: 8 * KiB,
  // One interactive figure, with what it imports.
  figure: 24 * KiB,
  // The figures' words in one language, which a translated page's figure loads.
  words: 10 * KiB,
  // The stylesheet every page loads.
  css: 56 * KiB,
};

/* A built page's HTML, by kind: [bytes as served, bytes compressed]. A map
   page (a scheme, or Assay) holds a story, every block's picture and text
   and three layouts of its map; it holds one drawing of its anatomy and
   each icon's drawing once (the tests below), which is what keeps it here. The page of Assay is the largest: fifteen
   parts, each with the modules it covers. */
export const PAGE_BUDGETS = {
  map: [304 * KiB, 46 * KiB],
  concept: [47 * KiB, 10.25 * KiB],
  gallery: [80 * KiB, 14 * KiB],
  other: [38 * KiB, 8 * KiB],
  // The same page in another script: Hindi takes three bytes a letter.
  translated: [52 * KiB, 10 * KiB],
  translatedConcept: [62 * KiB, 12 * KiB],
};
const languages = JSON.parse(await readFile(join(ROOT, 'content/i18n/languages.json'), 'utf8')).languages.map((l) => l.dir);
export const pageKind = (path, html) => (html.includes('data-map') ? 'map'
  : languages.some((l) => path.startsWith(`${l}/`)) ? (/^[a-z]+\/concepts\/(?!index\.html$)/.test(path) ? 'translatedConcept' : 'translated')
  : path === 'figures.html' ? 'gallery'
    : path.startsWith('concepts/') && path !== 'concepts/index.html' ? 'concept' : 'other');

/** The figures a built page shows before any layer is opened: those with
    no <details> around them. js/app.js loads a figure's module only when
    every layer around it is open. */
export function eagerFigures(html) {
  const out = [];
  let depth = 0;
  for (const m of html.matchAll(/<(\/?)details\b|data-figure="([a-z-]+)"/g)) {
    if (m[2]) { if (depth === 0) out.push(m[2]); }
    else depth += m[1] ? -1 : 1;
  }
  return out;
}

async function builtPages() {
  const pages = [];
  for (const dir of ['', ...languages.map((l) => `${l}/`)].flatMap((l) => [l, `${l}concepts/`, `${l}schemes/`])) {
    for (const f of await readdir(join(ROOT, dir))) if (f.endsWith('.html')) pages.push(`${dir}${f}`);
  }
  return pages;
}

test('each page\'s first load stays within its budget', async () => {
  const pages = await builtPages();
  assert.ok(pages.length > 10);
  for (const page of pages) {
    const html = await readFile(join(ROOT, page), 'utf8');
    const seen = new Map();
    const entries = ['js/theme.js', 'js/app.js'];
    if (html.includes('data-map')) entries.push('js/map.js');
    for (const f of eagerFigures(html)) entries.push(`js/figures/${f}.js`);
    for (const entry of entries) await closure(entry, seen);
    const size = total(seen);
    assert.ok(size <= BUDGETS.firstLoad, `${page}: first load is ${size} bytes (${[...seen.keys()].join(', ')}); budget ${BUDGETS.firstLoad}`);
  }
});

test('the pages\' own scripts stay within their budget', async () => {
  const seen = new Map();
  for (const entry of ['js/theme.js', 'js/app.js', 'js/map.js']) await closure(entry, seen);
  const size = total(seen);
  assert.ok(size <= BUDGETS.chrome, `theme, app and map are ${size} bytes; budget ${BUDGETS.chrome}`);
});

test('a figure inside a layer is not part of the first load', () => {
  assert.deepEqual(eagerFigures('<div data-figure="a"></div><details><summary>x</summary><div data-figure="b"></div><details><div data-figure="c"></div></details></details><div data-figure="d"></div>'), ['a', 'd']);
});

test('the map\'s script stays within its budget', async () => {
  const size = total(await closure('js/map.js'));
  assert.ok(size <= BUDGETS.map, `js/map.js with its imports is ${size} bytes; budget ${BUDGETS.map}`);
});

test('each figure stays within its budget', async () => {
  const figures = (await readdir(join(ROOT, 'js/figures'))).filter((f) => f.endsWith('.js'));
  assert.ok(figures.length > 0);
  for (const f of figures) {
    const size = total(await closure(`js/figures/${f}`));
    assert.ok(size <= BUDGETS.figure, `js/figures/${f} with its imports is ${size} bytes; budget ${BUDGETS.figure}`);
  }
});

test('the figures\' words stay within their budget in every language', async () => {
  for (const dir of languages) {
    const size = (await readFile(join(ROOT, `js/i18n/${dir}.js`))).length;
    assert.ok(size <= BUDGETS.words, `js/i18n/${dir}.js is ${size} bytes; budget ${BUDGETS.words}`);
  }
});

test('the import reader follows static imports, not dynamic ones', async () => {
  const app = await closure('js/app.js');
  assert.ok(![...app.keys()].some((p) => p.startsWith('js/figures/') || p === 'js/map.js'), 'app.js loads figures and the map on demand');
  const map = await closure('js/map.js');
  assert.ok(map.has('js/lib/map.js'), 'map.js imports its logic statically');
});

test('each built page stays within the budget of its kind, as served and compressed', async () => {
  const kinds = new Set();
  for (const page of await builtPages()) {
    const bytes = await readFile(join(ROOT, page));
    const kind = pageKind(page, bytes.toString('utf8'));
    kinds.add(kind);
    const [raw, zipped] = PAGE_BUDGETS[kind];
    assert.ok(bytes.length <= raw, `${page} (${kind}) is ${bytes.length} bytes; budget ${raw}`);
    const z = gzipSync(bytes, { level: 9 }).length;
    assert.ok(z <= zipped, `${page} (${kind}) is ${z} bytes compressed; budget ${zipped}`);
  }
  assert.deepEqual([...kinds].sort(), Object.keys(PAGE_BUDGETS).sort());
});

test('the stylesheet stays within its budget', async () => {
  const size = (await readFile(join(ROOT, 'css/assay.css'))).length;
  assert.ok(size <= BUDGETS.css, `css/assay.css is ${size} bytes; budget ${BUDGETS.css}`);
});

test('a page draws each icon and arrowhead once, and its anatomy for one parameter set', async () => {
  for (const page of await builtPages()) {
    const html = await readFile(join(ROOT, page), 'utf8');
    const symbols = [...html.matchAll(/<symbol id="(i-[a-z-]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(symbols).size, symbols.length, `${page}: a symbol twice`);
    const used = new Set([...html.matchAll(/ href="#(i-[a-z-]+)"/g)].map((m) => m[1]));
    assert.deepEqual([...used].sort(), [...symbols].sort(), `${page}: the sheet holds the icons the page uses, and no other`);
    assert.ok([...html.matchAll(/<marker id="dg-head(-s)?"/g)].length <= 2, `${page}: an arrowhead twice`);
    for (const [, id] of html.matchAll(/marker-end="url\(#(dg-[a-z-]+)\)"/g)) assert.ok(html.includes(`<marker id="${id}"`), `${page}: no arrowhead ${id}`);
    // Icons are references; a drawing outside the sheet would be a path
    // inside an icon's own svg.
    assert.doesNotMatch(html, /<svg class="icon"[^>]*><(?!use )/, `${page}: an icon drawn in place`);
    assert.ok([...html.matchAll(/id="anatomy-cases"/g)].length <= 1);
    if (html.includes('id="anatomy-cases"')) {
      const cases = html.slice(html.indexOf('id="anatomy-cases"'), html.indexOf('class="anatomy-key"'));
      assert.equal([...cases.matchAll(/<svg class="diagram/g)].length, 1, `${page}: one anatomy drawing`);
    }
  }
});
