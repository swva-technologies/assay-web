/* Weight budgets (plan §6, R8): what a page loads before anyone clicks.
   Every page loads js/theme.js and js/app.js; a page with a map also loads
   js/map.js. Each counts with the modules it imports statically; the
   figures' modules load only when their layer opens, and are budgeted on
   their own. Sizes are bytes as served (no compression), so a budget is
   only ever tightened by minifying, which this site does not do. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';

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
};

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
  for (const dir of ['', 'concepts/', 'schemes/']) {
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

test('the import reader follows static imports, not dynamic ones', async () => {
  const app = await closure('js/app.js');
  assert.ok(![...app.keys()].some((p) => p.startsWith('js/figures/') || p === 'js/map.js'), 'app.js loads figures and the map on demand');
  const map = await closure('js/map.js');
  assert.ok(map.has('js/lib/map.js'), 'map.js imports its logic statically');
});
