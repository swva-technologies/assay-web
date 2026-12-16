#!/usr/bin/env node
/* Browser probe: every page in headless Chromium, at phone and desktop
   widths, in both themes, with and without JavaScript. It asserts what the
   unit tests cannot see: no console error, no request leaving the origin
   (the CSP would block it; this proves nothing tries), no sideways overflow
   outside the figure scrollers, diagram text inside its boxes, and the
   reading-level switch, theme toggle and seed-tree figure working, the 404
   page styled and linked at any depth, and every asset requested with its
   version.

     node scripts/serve.mjs &
     node scripts/smoke.mjs        (SMOKE_BASE defaults to the local server)

   Needs playwright-core (CI installs it at test time; it is not a
   dependency of the site) or playwright. SMOKE_CHANNEL=chrome uses the
   machine's Chrome. */

import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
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

const site = JSON.parse(await readFile(new URL('../content/site.json', import.meta.url), 'utf8'));
const BASE = (process.env.SMOKE_BASE || `http://127.0.0.1:4180${new URL(site.url).pathname}`).replace(/\/$/, '');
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
  page.on('request', (r) => {
    const url = r.url();
    if (!url.startsWith(ORIGIN) && !url.startsWith('data:')) fail(`${label}: request left the origin: ${url}`);
    if (/\.(css|js|svg)(\?|$)/.test(url) && !/\?v=[0-9a-f]{12}$/.test(url)) fail(`${label}: ${url} is requested without its version`);
  });
  page.on('response', (r) => { if (r.status() >= 400 && r.request().resourceType() !== 'document') fail(`${label}: ${r.url()} answered ${r.status()}`); });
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
      // Every diagram's text: inside the drawing, and no two labels on top of
      // each other (the build's width estimate is only the first check).
      for (const svg of document.querySelectorAll('svg.diagram')) {
        const frame = svg.getBoundingClientRect();
        const texts = [...svg.querySelectorAll('text')].map((t) => [t, t.getBoundingClientRect()]);
        for (const [t, r] of texts) {
          if (r.left < frame.left - 0.5 || r.right > frame.right + 0.5 || r.top < frame.top - 0.5 || r.bottom > frame.bottom + 0.5) out.push(`diagram text "${t.textContent}" leaves the drawing`);
        }
        for (let i = 0; i < texts.length; i += 1) {
          for (let j = i + 1; j < texts.length; j += 1) {
            const [a, ra] = texts[i];
            const [b, rb] = texts[j];
            const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
            const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
            if (ox > 1 && oy > 2) out.push(`diagram text "${a.textContent}" overlaps "${b.textContent}"`);
          }
        }
      }
      // A shape with a role is outlined in the role's colour, the colour the
      // figure's legend shows for it.
      for (const fig of document.querySelectorAll('figure.figure')) {
        for (const role of ['secret', 'public', 'hash', 'proof']) {
          const swatch = fig.querySelector(`.swatch-${role}`);
          for (const shape of fig.querySelectorAll(`svg rect.dg-${role}, svg path.dg-${role}`)) {
            if (!swatch) { out.push(`${fig.id}: a ${role} shape, and no ${role} in the legend`); break; }
            if (getComputedStyle(shape).stroke !== getComputedStyle(swatch).borderTopColor) out.push(`${fig.id}: a ${role} ${shape.getAttribute('class')} is not outlined in the ${role} colour`);
          }
        }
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

// The 404 page, served in place of a missing page at any depth: styled,
// scripted, and its links lead back into the site.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 900 } });
  const page = await context.newPage();
  page.on('console', (m) => {
    // The browser logs the document's own 404 status; that one is expected.
    const own = m.location().url === page.url() && /status of 404/.test(m.text());
    if (['error', 'warning'].includes(m.type()) && !own) fail(`404: console ${m.type()}: ${m.text()}`);
  });
  page.on('response', (r) => { if (r.status() >= 400 && r.request().resourceType() !== 'document') fail(`404: ${r.url()} answered ${r.status()}`); });
  for (const missing of ['no-such-page.html', 'schemes/no/such/page.html']) {
    const response = await page.goto(`${BASE}/${missing}`, { waitUntil: 'networkidle' });
    if (response.status() !== 404) fail(`404: ${missing} answered ${response.status()}`);
    const styled = await page.evaluate(() => getComputedStyle(document.querySelector('.site-header')).position !== 'static'
      || getComputedStyle(document.body).backgroundColor !== 'rgba(0, 0, 0, 0)');
    if (!styled) fail(`404: ${missing} is unstyled`);
    if (await page.locator('#theme-toggle').isHidden()) fail(`404: ${missing}: the scripts did not run`);
    await page.click('main a[href$="schemes/index.html"]');
    await page.waitForLoadState('networkidle');
    if (!page.url().endsWith('/schemes/index.html') || await page.title() !== 'Schemes — Assay, explained') fail(`404: ${missing}: the Schemes link does not lead to the schemes`);
  }
  await context.close();
}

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
console.log(`smoke: ${PAGES.length} pages, 7 configurations, the 404 page at depth, behaviour checks passed`);
