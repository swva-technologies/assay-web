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
  // Before any interaction, on any page: theme, app and, with a map, the map's focus.
  firstLoad: 16 * KiB,
  // The map's focus with its logic.
  map: 8 * KiB,
  // One interactive figure, with what it imports.
  figure: 24 * KiB,
};

test('the first load stays within its budget', async () => {
  const seen = new Map();
  for (const entry of ['js/theme.js', 'js/app.js', 'js/map.js']) await closure(entry, seen);
  const size = total(seen);
  assert.ok(size <= BUDGETS.firstLoad, `first load is ${size} bytes (${[...seen.keys()].join(', ')}); budget ${BUDGETS.firstLoad}`);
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
