#!/usr/bin/env node
/* Browser probe: every page in headless Chromium, at phone and desktop
   widths, in both themes, with and without JavaScript. It asserts what the
   unit tests cannot see: no console error, no request leaving the origin
   (the CSP would block it; this proves nothing tries), no sideways overflow
   outside the figure scrollers, diagram text inside its boxes, and the
   reading-level switch, theme toggle and seed-tree figure working.

     python3 -m http.server 4180 --bind 127.0.0.1 &
     SMOKE_BASE=http://127.0.0.1:4180 node scripts/smoke.mjs

   Needs playwright-core (CI installs it at test time; it is not a
   dependency of the site) or playwright. SMOKE_CHANNEL=chrome uses the
   machine's Chrome. */

import { createRequire } from 'node:module';
import { buildSite } from './build.mjs';

const require = createRequire(import.meta.url);
let chromium;
for (const name of ['playwright-core', 'playwright']) {
  try { ({ chromium } = require(name)); break; } catch { /* try the next */ }
}
if (!chromium) {
  console.error('playwright-core is not installed: npm install --no-save playwright-core');
  process.exit(2);
}

const BASE = process.env.SMOKE_BASE || 'http://127.0.0.1:4180';
const ORIGIN = new URL(BASE).origin;
const PAGES = (await buildSite()).map(([path]) => path);
const failures = [];
const fail = (msg) => { failures.push(msg); console.error(`FAIL ${msg}`); };

const browser = await chromium.launch({ headless: true, ...(process.env.SMOKE_CHANNEL ? { channel: process.env.SMOKE_CHANNEL } : {}) });

async function visit({ width, height, scheme, js }) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, javaScriptEnabled: js });
  const page = await context.newPage();
  const label = `${width}px ${scheme}${js ? '' : ' no-js'}`;
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) fail(`${label}: console ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => fail(`${label}: ${e.message}`));
  page.on('request', (r) => { if (!r.url().startsWith(ORIGIN) && !r.url().startsWith('data:')) fail(`${label}: request left the origin: ${r.url()}`); });
  for (const path of PAGES) {
    await page.goto(`${BASE}/${path}`, { waitUntil: 'networkidle' });
    const report = await page.evaluate(() => {
      const out = [];
      // Measure with every precise layer open: the widest content lives there.
      for (const d of document.querySelectorAll('details')) d.open = true;
      if (document.documentElement.scrollWidth > innerWidth + 1) {
        const culprits = [...document.querySelectorAll('body *')]
          .filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.figure-scroll, .table-wrap, .site-nav'))
          .slice(0, 3).map((e) => `${e.tagName}.${e.className}`);
        out.push(`page overflows sideways (${culprits.join(', ')})`);
      }
      for (const node of document.querySelectorAll('.dg-node')) {
        const box = node.querySelector('rect').getBoundingClientRect();
        for (const t of node.querySelectorAll('text')) {
          const r = t.getBoundingClientRect();
          if (r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5) {
            out.push(`diagram text "${t.textContent}" leaves its box`);
          }
        }
      }
      return out;
    });
    for (const r of report) fail(`${label} ${path}: ${r}`);
  }
  await context.close();
}

for (const width of [320, 390, 1280]) for (const scheme of ['light', 'dark']) await visit({ width, height: 900, scheme, js: true });
await visit({ width: 390, height: 900, scheme: 'light', js: false });

// Behaviour, on the LESS page.
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => fail(`behaviour: ${e.message}`));
  await page.goto(`${BASE}/schemes/less.html`, { waitUntil: 'networkidle' });

  const openLayers = () => page.$$eval('details.precise', (ds) => ds.filter((d) => d.open).length);
  const total = await page.$$eval('details.precise', (ds) => ds.length);
  if (await openLayers() !== 0) fail('reading level: precise layers start closed');
  await page.click('#reading-level [data-level="precise"]');
  if (await openLayers() !== total) fail('reading level: Precise opens every layer');
  await page.reload({ waitUntil: 'networkidle' });
  if (await openLayers() !== total) fail('reading level: the choice survives a reload');
  await page.click('#reading-level [data-level="plain"]');
  if (await openLayers() !== 0) fail('reading level: Plain closes every layer');

  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const before = await theme();
  await page.click('#theme-toggle');
  if (await theme() === before) fail('theme toggle: the theme changes');
  await page.reload({ waitUntil: 'networkidle' });
  if (await theme() === before) fail('theme toggle: the choice survives a reload');

  const leaf = page.locator('[data-figure="seed-tree"] [data-leaf="0"]');
  if (await leaf.count() !== 1) fail('seed tree: the figure mounts');
  else {
    const readout = page.locator('[data-figure="seed-tree"] .readout').first();
    const pressed = await leaf.getAttribute('aria-pressed');
    const text = await readout.textContent();
    await leaf.click();
    const after = page.locator('[data-figure="seed-tree"] [data-leaf="0"]');
    if (await after.getAttribute('aria-pressed') === pressed) fail('seed tree: a click toggles the round');
    if (await readout.textContent() === text) fail('seed tree: the readout follows');
    await after.focus();
    await page.keyboard.press('Enter');
    if (await page.locator('[data-figure="seed-tree"] [data-leaf="0"]').getAttribute('aria-pressed') !== pressed) fail('seed tree: Enter toggles back');
    await page.selectOption('#seed-tree-rounds', '32');
    if (await page.locator('[data-figure="seed-tree"] [data-leaf]').count() !== 32) fail('seed tree: 32 rounds draw 32 leaves');
  }
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} smoke failure(s)`);
  process.exit(1);
}
console.log(`smoke: ${PAGES.length} pages, 7 configurations, behaviour checks passed`);
