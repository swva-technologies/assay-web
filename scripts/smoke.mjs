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

async function visit({ width, height, scheme, js, forced = false }) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, javaScriptEnabled: js, forcedColors: forced ? 'active' : 'none' });
  const page = await context.newPage();
  const label = `${width}px ${scheme}${forced ? ' forced colours' : ''}${js ? '' : ' no-js'}`;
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
    // First paint is the page's final layout: the layout shift of the load,
    // before anything is opened, stays under 0.02.
    if (js) {
      const shift = await page.evaluate(() => new Promise((done) => {
        let sum = 0;
        new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) sum += e.value; })
          .observe({ type: 'layout-shift', buffered: true });
        requestAnimationFrame(() => requestAnimationFrame(() => done(sum)));
      }));
      if (shift >= 0.02) fail(`${label} ${path}: first-paint layout shift ${shift.toFixed(3)} (budget 0.02)`);
    }
    // In forced colours, what marks a state must still show: an expandable
    // section's outline, and on a map the selected box and its lit edges.
    if (forced) {
      const lost = await page.evaluate(async () => {
        const out = [];
        const visible = (c) => c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)';
        const summary = document.querySelector('summary');
        if (summary && !visible(getComputedStyle(summary).borderTopColor)) out.push('a summary has no outline');
        const svg = [...document.querySelectorAll('.map-svg')].find((x) => x.getBoundingClientRect().width > 0);
        const node = svg?.querySelector('.map-node');
        if (node) {
          location.hash = node.dataset.block;
          await new Promise((done) => requestAnimationFrame(done));
          const sel = svg.querySelector('.map-node.is-selected rect');
          const plain = svg.querySelector('.map-node:not(.is-selected):not(.is-near) rect');
          if (!sel) out.push('selecting a block marks no box');
          else if (plain && getComputedStyle(sel).stroke === getComputedStyle(plain).stroke) out.push('the selected box looks like any other');
          history.replaceState(null, '', location.pathname);
        }
        return out;
      });
      for (const r of lost) fail(`${label} ${path}: ${r}`);
    }
    const report = await page.evaluate((forcedColours) => {
      const out = [];
      // Where a drawing's text is painted. Its box has the height of a line
      // of its font, which some fonts (Noto Sans, and most for Arabic and
      // Hindi) make much taller than the letters; the letters are measured
      // on their baseline. Sideways the box is what is painted.
      const pen = document.createElement('canvas').getContext('2d');
      const painted = (text) => {
        const r = text.getBoundingClientRect();
        if (!pen || !r.width || text.querySelector('tspan')) return r;
        const css = getComputedStyle(text);
        pen.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
        const ink = pen.measureText(text.textContent);
        const at = text.getStartPositionOfChar(0).matrixTransform(text.getScreenCTM());
        return { left: r.left, right: r.right, top: Math.max(r.top, at.y - ink.actualBoundingBoxAscent), bottom: Math.min(r.bottom, at.y + ink.actualBoundingBoxDescent) };
      };
      // Measure with every precise layer open: the widest content lives there.
      for (const d of document.querySelectorAll('details')) d.open = true;
      if (document.documentElement.scrollWidth > innerWidth + 1) {
        const culprits = [...document.querySelectorAll('body *')]
          .filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.figure-scroll, .table-wrap, .site-nav'))
          .slice(0, 3).map((e) => `${e.tagName}.${e.className}`);
        out.push(`page overflows sideways (${culprits.join(', ')})`);
      }
      // A figure drawn for a phone (a scene, a tape, 280 pixels wide) shows
      // whole, with no sideways scroll, at every width the probe visits.
      for (const svg of document.querySelectorAll('svg.dg-scene, svg.dg-tape')) {
        const frame = svg.closest('.figure-scroll');
        if (frame && frame.getBoundingClientRect().width > 0 && svg.getBoundingClientRect().width <= 282 && frame.scrollWidth > frame.clientWidth + 1) {
          out.push(`figure ${svg.closest('figure')?.id}: a ${Math.round(svg.getBoundingClientRect().width)}px figure scrolls sideways in ${frame.clientWidth}px`);
        }
      }
      // Every diagram's text: inside the drawing, and no two labels on top of
      // each other (the build's width estimate is only the first check).
      for (const svg of document.querySelectorAll('svg.diagram')) {
        const frame = svg.getBoundingClientRect();
        const texts = [...svg.querySelectorAll('text')].map((t) => [t, painted(t)]);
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
      // figure's legend shows for it (a story's steps share the story's one key).
      // (Not in forced colours, where the system's colours replace roles'.)
      for (const fig of forcedColours ? [] : document.querySelectorAll('figure.figure')) {
        for (const role of ['secret', 'public', 'hash', 'proof']) {
          const swatch = fig.querySelector(`.swatch-${role}`) ?? fig.closest('.story')?.querySelector(`.story-key .swatch-${role}`);
          for (const shape of fig.querySelectorAll(`svg rect.dg-${role}, svg path.dg-${role}`)) {
            if (!swatch) { out.push(`${fig.id}: a ${role} shape, and no ${role} in the legend`); break; }
            if (getComputedStyle(shape).stroke !== getComputedStyle(swatch).borderTopColor) out.push(`${fig.id}: a ${role} ${shape.getAttribute('class')} is not outlined in the ${role} colour`);
          }
        }
      }
      // A map: one layout shows, it fits its frame without scrolling, and
      // every label stays inside its box.
      const maps = [...document.querySelectorAll('svg.map-svg')];
      if (maps.length) {
        const shown = maps.filter((s) => s.getBoundingClientRect().width > 0);
        if (shown.length !== 1) out.push(`map: ${shown.length} layouts show, not one`);
        for (const svg of shown) {
          const frame = svg.closest('.map-scroll');
          if (svg.getBoundingClientRect().width > frame.clientWidth + 0.5) out.push(`map: the ${svg.getAttribute('class')} layout is wider than its frame (${Math.round(svg.getBoundingClientRect().width)} > ${frame.clientWidth})`);
          for (const node of svg.querySelectorAll('.map-node')) {
            const box = node.querySelector('rect').getBoundingClientRect();
            for (const t of node.querySelectorAll('tspan, text.map-kind')) {
              const r = t.getBoundingClientRect();
              if (r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5) out.push(`map text "${t.textContent}" leaves its box`);
            }
          }
          // Edges stay inside the drawing and off the lanes' titles.
          const area = svg.getBoundingClientRect();
          const titles = [...svg.querySelectorAll('.map-lane-title')].map((t) => t.getBoundingClientRect());
          for (const e of svg.querySelectorAll('.map-edge')) {
            const r = e.getBoundingClientRect();
            if (r.left < area.left - 0.5 || r.right > area.right + 0.5 || r.top < area.top - 0.5 || r.bottom > area.bottom + 0.5) out.push(`map edge ${e.dataset.from} → ${e.dataset.to} leaves the drawing`);
            const len = e.getTotalLength();
            for (let k = 0; k <= 40; k += 1) {
              const p = e.getPointAtLength((len * k) / 40);
              const m = e.getScreenCTM();
              const x = m.a * p.x + m.c * p.y + m.e;
              const y = m.b * p.x + m.d * p.y + m.f;
              if (titles.some((t) => x >= t.left && x <= t.right && y >= t.top && y <= t.bottom)) { out.push(`map edge ${e.dataset.from} → ${e.dataset.to} crosses a lane title`); break; }
            }
          }
        }
      }
      for (const node of document.querySelectorAll('.dg-node')) {
        const box = node.querySelector('rect').getBoundingClientRect();
        for (const t of node.querySelectorAll('text')) {
          const r = painted(t);
          if (r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5) {
            out.push(`diagram text "${t.textContent}" leaves its box`);
          }
        }
      }
      return out;
    }, forced);
    for (const r of report) fail(`${label} ${path}: ${r}`);
  }
  await context.close();
}

// Each configuration has a context of its own, so three run at a time; most
// of a visit is waiting for the page to fall quiet.
const visits = [
  ...[320, 390, 1280].flatMap((width) => ['light', 'dark'].map((scheme) => ({ width, height: 900, scheme, js: true }))),
  { width: 390, height: 900, scheme: 'light', js: false },
  ...[390, 1280].map((width) => ({ width, height: 900, scheme: 'dark', js: true, forced: true })),
];
await Promise.all([0, 1, 2].map(async () => { while (visits.length) await visit(visits.shift()); }));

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
    if (!page.url().endsWith('/schemes/index.html') || !(await page.title()).includes('signature schemes')) fail(`404: ${missing}: the Schemes link does not lead to the schemes`);
  }
  await context.close();
}

// Print, from a page with a block selected: every block prints, with every
// layer's content, and the site's controls do not.
{
  const context = await browser.newContext({ viewport: { width: 800, height: 1100 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => fail(`print: ${e.message}`));
  for (const path of ['how-it-works.html#signatures', 'how-it-works.html#kat', 'schemes/faest.html']) {
    await page.goto(`${BASE}/${path}`, { waitUntil: 'networkidle' });
    await page.emulateMedia({ media: 'print' });
    const r = await page.evaluate(() => ({
      hidden: [...document.querySelectorAll('article.map-block')].filter((a) => a.getBoundingClientRect().height === 0).map((a) => a.id),
      closed: [...document.querySelectorAll('details > :not(summary)')].filter((e) => e.getBoundingClientRect().height === 0).length,
      controls: [...document.querySelectorAll('.site-header, .map-hint')].filter((e) => e.getBoundingClientRect().height > 0).length,
      dimmed: [...document.querySelectorAll('.map-edge')].filter((e) => e.getBoundingClientRect().width > 0 && (getComputedStyle(e).opacity !== '1' || getComputedStyle(e).visibility !== 'visible')).length,
      acts: [...document.querySelectorAll('.story-act')].filter((a) => a.getBoundingClientRect().height === 0).length,
    }));
    if (r.hidden.length) fail(`print ${path}: blocks ${r.hidden.join(', ')} do not print`);
    if (r.closed) fail(`print ${path}: ${r.closed} layers print closed`);
    if (r.controls) fail(`print ${path}: the header or the map's hint prints`);
    if (r.dimmed) fail(`print ${path}: ${r.dimmed} map lines print faded or not at all`);
    if (r.acts) fail(`print ${path}: ${r.acts} acts of the story do not print`);
    await page.emulateMedia({ media: 'screen' });
  }
  await context.close();
}

// A map whose script fails to load reads as it does without script: every
// block shows, and every line of the map is drawn.
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.route(/\/js\/map\.js/, (route) => route.abort());
  await page.goto(`${BASE}/how-it-works.html`, { waitUntil: 'networkidle' });
  const shown = await page.$$eval('article.map-block', (as) => [as.length, as.filter((a) => a.getBoundingClientRect().height > 0).length]);
  if (shown[0] === 0 || shown[0] !== shown[1]) fail(`failed map script: ${shown[1]} of ${shown[0]} blocks show`);
  const undrawn = await page.$$eval('svg.map-large .map-edge', (es) => es.filter((e) => getComputedStyle(e).visibility !== 'visible').length);
  if (undrawn) fail(`failed map script: ${undrawn} lines of the map are not drawn`);
  await context.close();
}

// Behaviour, on the map of Assay.
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => fail(`behaviour: ${e.message}`));
  await page.goto(`${BASE}/how-it-works.html`, { waitUntil: 'networkidle' });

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

  // The map: every block's card shows from the start, and the map draws no
  // line until a box is selected or pointed at; a box selects in place and
  // lights its neighbours, with what it is under the map; Escape clears;
  // the arrow keys move between boxes.
  {
    const cards = () => page.$$eval('article.map-block', (as) => [as.length, as.filter((a) => a.getBoundingClientRect().height > 0).length]);
    const info = () => page.$$eval('.map-info-item', (xs) => xs.filter((x) => x.getBoundingClientRect().height > 0).map((x) => x.dataset.for));
    const drawn = () => page.$$eval('svg.map-large .map-edge', (es) => es.filter((e) => getComputedStyle(e).visibility === 'visible').map((e) => [e.dataset.from, e.dataset.to]));
    // For a screen reader and a keyboard: the map is one Tab stop; each box
    // is described by its connections; the map by the keyboard hint.
    const sr = await page.evaluate(() => {
      const out = [];
      const svg = [...document.querySelectorAll('.map-svg')].find((x) => x.getBoundingClientRect().width > 0);
      const tabbable = [...svg.querySelectorAll('.map-node')].filter((n) => n.getAttribute('tabindex') !== '-1');
      if (tabbable.length !== 1) out.push(`the map has ${tabbable.length} Tab stops, not one`);
      const hint = document.getElementById(svg.getAttribute('aria-describedby') ?? '');
      if (!hint || !/arrow keys/.test(hint.textContent)) out.push('the map is not described by the keyboard hint');
      for (const n of svg.querySelectorAll('.map-node[aria-describedby]')) {
        const d = document.getElementById(n.getAttribute('aria-describedby'));
        if (!d || !d.textContent.trim()) out.push(`box ${n.dataset.block} is described by nothing`);
      }
      if (!svg.querySelector('.map-node[aria-describedby]')) out.push('no box is described by its connections');
      if ([...svg.querySelectorAll('.map-node')].some((n) => !/: /.test(n.getAttribute('aria-label') ?? ''))) out.push('a box has no name with its evidence');
      return out;
    });
    for (const r of sr) fail(`map: ${r}`);
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
    let presses = 0;
    while (presses < 80 && !(await page.evaluate(() => document.activeElement?.classList?.contains('map-node')))) { await page.keyboard.press('Tab'); presses += 1; }
    if (presses === 80) fail('map: Tab never reaches the map');
    else {
      await page.keyboard.press('ArrowRight');
      const moved = await page.evaluate(() => [document.activeElement?.dataset?.block, document.activeElement?.getAttribute('tabindex')]);
      if (moved[1] !== '0') fail('map: the box the arrow keys reach becomes the Tab stop');
      await page.keyboard.press('Tab');
      if (await page.evaluate(() => document.activeElement?.classList?.contains('map-node'))) fail('map: Tab from a box leaves the map');
    }
    await page.reload({ waitUntil: 'networkidle' });
    const [all, showing] = await cards();
    if (all === 0 || all !== showing) fail(`map: every block's card shows from the start (${showing} of ${all})`);
    if ((await info()).length !== 0) fail('map: nothing is selected at the start');
    if ((await drawn()).length !== 0) fail(`map: the starting state draws no line (got ${(await drawn()).length})`);
    // A closed card is short: its sentence takes at most three lines where
    // cards sit two to a row, and every layer of it is closed.
    const lines = await page.$eval('#signatures .purpose', (p) => Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)));
    if (lines > 3) fail(`map: a block's purpose takes ${lines} lines on a desktop; a closed card allows 3`);
    if (await page.$$eval('#signatures details', (ds) => ds.filter((d) => d.open).length) !== 0) fail('map: a card starts with its layers closed');
    // A collapsible looks like a control: a chevron, and "Show" or "Hide".
    const summary = await page.$eval('#signatures-how > summary', (el) => ({ chevron: getComputedStyle(el, '::before').borderRightStyle, hint: getComputedStyle(el, '::after').content, border: getComputedStyle(el).borderTopStyle }));
    if (summary.chevron !== 'solid' || !/Show/.test(summary.hint) || summary.border !== 'solid') fail(`summary: no chevron, hint or outline (${JSON.stringify(summary)})`);
    // An open card takes the whole row; a closed one shares it.
    const widths = await page.evaluate(() => {
      const card = document.getElementById('signatures');
      const closed = card.getBoundingClientRect().width;
      card.querySelector('.block-fold').open = true;
      const open = card.getBoundingClientRect().width;
      card.querySelector('.block-fold').open = false;
      return [closed, open, card.parentElement.getBoundingClientRect().width];
    });
    if (!(widths[0] < widths[2] * 0.6 && widths[1] > widths[2] - 1)) fail(`map: a closed card shares its row and an open one takes it (${widths.map(Math.round)})`);

    const map = page.locator('svg.map-large');
    const address = page.url();
    await map.locator('.map-node[data-block="signatures"]').click();
    if (page.url() !== address) fail('map: selecting a box stays on the map');
    if ((await info()).join() !== 'signatures') fail(`map: selecting a box shows what it is under the map (got ${await info()})`);
    const near = await map.locator('.map-node.is-near').count();
    const expected = await page.$$eval('svg.map-large .map-edge', (es) => new Set(es.filter((e) => e.dataset.from === 'signatures' || e.dataset.to === 'signatures').map((e) => (e.dataset.from === 'signatures' ? e.dataset.to : e.dataset.from))).size);
    if (near !== expected || near === 0) fail(`map: the block's ${expected} neighbours are lit (got ${near})`);
    const lit = await drawn();
    if (lit.length === 0 || !lit.every(([from, to]) => from === 'signatures' || to === 'signatures')) fail(`map: the selected block's lines are drawn, and only they (got ${lit.length})`);
    if (await map.locator('.map-node[data-block="signatures"]').getAttribute('aria-current') !== 'true') fail('map: the selected box is marked current');
    await page.keyboard.press('Escape');
    if ((await info()).length !== 0 || (await drawn()).length !== 0) fail('map: Escape clears the selection');
    if (await page.evaluate(() => document.activeElement?.dataset?.block) !== 'signatures') fail('map: Escape puts focus back on the block\'s box');
    await page.keyboard.press('ArrowLeft');
    const moved = await page.evaluate(() => document.activeElement?.dataset?.block);
    if (!moved || moved === 'signatures') fail('map: the arrow keys move between boxes');
    await page.keyboard.press('Enter');
    if ((await info()).join() !== moved) fail(`map: Enter selects the box in focus (got ${await info()})`);
    // The text under the map leads to the block's card, which opens.
    await page.click(`#map-info-${moved} a.btn`);
    await page.waitForFunction((id) => document.getElementById(`${id}-how`).open, moved, { timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(800); // a smooth scroll
    if (!page.url().endsWith(`#${moved}`)) fail('map: the selection links its block');
    if (!(await page.$eval(`#${moved}-how`, (d) => d.open))) fail('map: the link under the map opens the block\'s card');
    if (!(await page.$eval(`#${moved}`, (a) => { const r = a.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }))) fail('map: the link under the map scrolls to the card');
    // From a card, "see it among the other blocks" selects it on the map.
    await page.click('#signatures-how > summary');
    await page.click('#signatures a[data-on-map]');
    if ((await info()).join() !== 'signatures') fail(`map: a card's link to the map selects the block (got ${await info()})`);
    // Keyboard focus stays visible on a box the selection also marks: select a
    // block, then walk its box and a neighbour with the keyboard.
    await page.goto(`${BASE}/how-it-works.html#signatures`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.map-svg.has-selection');
    if (!(await page.$eval('#signatures-how', (d) => d.open))) fail('map: a link to a block opens its card');
    await page.keyboard.press('Shift');
    for (const kind of ['is-selected', 'is-near']) {
      const dash = await page.evaluate((k) => {
        const svg = [...document.querySelectorAll('.map-svg')].find((x) => x.getBoundingClientRect().width > 0);
        const node = svg.querySelector(`.map-node.${k}`);
        node.focus();
        return node.matches(':focus-visible') ? getComputedStyle(node.querySelector('rect')).strokeDasharray : 'not focus-visible';
      }, kind);
      if (dash === 'none' || dash === 'not focus-visible') fail(`map: a focused box that is ${kind.slice(3)} shows no focus mark (${dash})`);
    }
    await page.goto(`${BASE}/how-it-works.html`, { waitUntil: 'networkidle' });
    await page.goto(`${BASE}/how-it-works.html#signatures-goal-round`, { waitUntil: 'networkidle' });
    if ((await info()).join() !== 'signatures') fail('map: a link to a goal selects its block');
    if (!(await page.$eval('#signatures-how', (d) => d.open))) fail('map: a link to a goal opens its card');
    await page.waitForTimeout(800); // a smooth scroll
    if (!(await page.$eval('#signatures-goal-round', (a) => { const r = a.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }))) fail('map: a link to a goal scrolls to it');
    // Pointing at a box draws only its lines and lights its neighbours;
    // pointing away draws none again.
    await page.goto(`${BASE}/how-it-works.html`, { waitUntil: 'networkidle' });
    await map.locator('.map-node[data-block="multiround"]').hover();
    const hovered = await drawn();
    if (hovered.length === 0 || !hovered.every(([from, to]) => from === 'multiround' || to === 'multiround')) fail('map: pointing at a box draws its own lines');
    await page.mouse.move(1, 1);
    if ((await drawn()).length !== 0 || await page.$eval('svg.map-large', (svg) => svg.classList.contains('has-selection'))) fail('map: pointing away draws no line');
  }

  // The map of Assay: the same component, with layers read from Assay's
  // source; a link to one opens it.
  await page.goto(`${BASE}/how-it-works.html#gates-made`, { waitUntil: 'networkidle' });
  {
    if (!(await page.$eval('#gates-how', (d) => d.open))) fail('assay map: a link to a layer opens its card');
    if ((await page.$$eval('.map-info-item', (xs) => xs.filter((x) => x.getBoundingClientRect().height > 0).map((x) => x.dataset.for))).join() !== 'gates') fail('assay map: a link into a block selects it on the map');
    const rows = await page.$$eval('#gates-made tbody tr', (rs) => rs.filter((r) => r.getBoundingClientRect().height > 0).length);
    if (rows < 5) fail(`assay map: the gates' results at the pin are listed (got ${rows} rows)`);
    await page.goto(`${BASE}/how-it-works.html`, { waitUntil: 'networkidle' });
    const nodes = await page.$$eval('svg.map-large .map-node', (ns) => ns.length);
    if (nodes < 8) fail(`assay map: the parts of Assay are drawn (got ${nodes})`);

    // The live known-answer test: the browser's generator reproduces test 0
    // of the NIST files, and the record follows the chosen test.
    await page.goto(`${BASE}/how-it-works.html#kat-how`, { waitUntil: 'networkidle' });
    const kat = page.locator('[data-figure="kat-record"]');
    // Its module loads once its layer is open; wait for it to draw.
    await kat.locator('.rsp-table').waitFor({ timeout: 5000 }).catch(() => {});
    if (!(await kat.textContent()).includes('Same seed and message as test 0 of every NIST signature file')) fail('kat figure: test 0 matches the NIST files');
    if (await kat.locator('.rsp-table tbody tr').count() !== 8) fail('kat figure: the record has its eight fields');
    if (!(await kat.textContent()).includes('accepted')) fail('kat figure: the toy signature verifies');
    await page.fill('#kat-test', '99');
    if (!(await kat.textContent()).includes('3300')) fail('kat figure: test 99 has a 3300-byte message');

    // The security-level check: the example challenge term meets category
    // 1 alone; with a third term of 2^-128 the slack rises and it does not.
    await page.goto(`${BASE}/how-it-works.html#security-level-how`, { waitUntil: 'networkidle' });
    const sl = page.locator('[data-figure="security-level"]');
    if (!(await sl.locator('.readout[aria-live]').textContent()).includes('Meets 128 bits')) fail('security level: the example challenge term meets 128 bits');
    await sl.getByRole('button', { name: 'Add a term' }).click();
    await sl.getByRole('textbox', { name: 'Term 2: space' }).fill('2^128');
    if (!(await sl.locator('.readout[aria-live]').textContent()).includes('Does not meet 128 bits')) fail('security level: a 2^-128 term with slack 1 fails the check');
    await sl.getByRole('button', { name: 'Remove term 2' }).click();
    if (!(await sl.locator('.readout[aria-live]').textContent()).includes('Meets 128 bits')) fail('security level: removing the term restores the check');
  }

  // A scheme page: the story shows one act at a time behind its tabs, a
  // link into another act shows that act, and the anatomy shows the chosen
  // parameter set's drawing.
  {
    await page.goto(`${BASE}/schemes/faest.html`, { waitUntil: 'networkidle' });
    const acts = () => page.$$eval('.story-act', (as) => as.filter((a) => a.getBoundingClientRect().height > 0).map((a) => a.id));
    const pressed = () => page.$$eval('.story .tab', (bs) => bs.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.tab));
    if ((await acts()).join() !== 'story-keys') fail(`story: the first act shows alone at the start (got ${await acts()})`);
    await page.click('.story .tab[data-tab="story-sign"]');
    if ((await acts()).join() !== 'story-sign' || (await pressed()).join() !== 'story-sign') fail(`story: a tab shows its act alone (got ${await acts()})`);
    await page.click('#story-sign .story-next a');
    await page.waitForFunction(() => document.getElementById('story-verify').classList.contains('is-current'), null, { timeout: 2000 }).catch(() => {});
    if ((await acts()).join() !== 'story-verify' || (await pressed()).join() !== 'story-verify') fail(`story: "Next" shows the next act (got ${await acts()})`);
    await page.goto(`${BASE}/schemes/faest.html#story-sign-3`, { waitUntil: 'networkidle' });
    if ((await acts()).join() !== 'story-sign') fail(`story: a link to a step shows its act (got ${await acts()})`);
    await page.waitForTimeout(800); // a smooth scroll
    if (!(await page.$eval('#story-sign-3', (a) => { const r = a.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }))) fail('story: a link to a step scrolls to it');
    // A step's link to a block opens that block's card.
    await page.click('#story-sign-3 .step-blocks a');
    await page.waitForFunction(() => document.getElementById('witness-how').open, null, { timeout: 2000 }).catch(() => {});
    if (!(await page.$eval('#witness-how', (d) => d.open))) fail('story: a step\'s link to a block opens its card');
    if ((await page.$$eval('figure.figure', (fs) => fs.filter((f) => f.closest('.story-step')).length)) !== (await page.$$eval('.story-step', (xs) => xs.length))) fail('story: every step has a figure');

    // The page holds one drawing; the chooser draws another set from the
    // lengths the page carries, with a text alternative and a caption of
    // its own, inside its frame and with every part's size in the key.
    const drawn = () => page.$eval('#anatomy-cases', (c) => ({
      set: c.dataset.case, drawings: c.querySelectorAll('svg.diagram').length, text: c.textContent,
      named: document.getElementById(c.querySelector('svg').getAttribute('aria-labelledby').split(' ')[0])?.textContent ?? '',
      caption: c.querySelector('figcaption').textContent,
      outside: [...c.querySelectorAll('svg text')].filter((t) => { const r = t.getBoundingClientRect(); const f = c.querySelector('svg').getBoundingClientRect(); return r.left < f.left - 1 || r.right > f.right + 1 || r.bottom > f.bottom + 1; }).length,
    }));
    let d = await drawn();
    if (d.set !== 'FAEST-128s' || d.drawings !== 1 || !d.text.includes('4,066 bytes')) fail(`anatomy: the first parameter set is drawn at the start, alone (got ${d.set}, ${d.drawings} drawings)`);
    await page.selectOption('#anatomy-set', 'FAEST-256f');
    await page.waitForFunction(() => document.getElementById('anatomy-cases').dataset.case === 'FAEST-256f', null, { timeout: 3000 }).catch(() => {});
    d = await drawn();
    if (d.set !== 'FAEST-256f' || d.drawings !== 1) fail(`anatomy: the chooser draws the chosen set (got ${d.set}, ${d.drawings} drawings)`);
    if (!/20,856 bytes/.test(d.text)) fail('anatomy: the chosen set\'s drawing gives its signature size');
    if (!d.named.includes('FAEST-256f') || !d.caption.startsWith('FAEST-256f')) fail(`anatomy: the chosen set's drawing is named and captioned for it (got "${d.named}", "${d.caption}")`);
    if (d.outside) fail(`anatomy: ${d.outside} texts of the chosen set's drawing are outside it`);
    await page.selectOption('#anatomy-set', 'FAEST-128s');
    await page.waitForFunction(() => document.getElementById('anatomy-cases').dataset.case === 'FAEST-128s', null, { timeout: 3000 }).catch(() => {});
    if (!(await drawn()).text.includes('4,066 bytes')) fail('anatomy: choosing the first set again draws it');
    // Every block has a picture, behind its fold.
    const bare = await page.$$eval('article.map-block', (as) => as.filter((a) => !a.querySelector('.block-fold .block-picture svg')).map((a) => a.id));
    if (bare.length) fail(`blocks: ${bare.join(', ')} have no picture`);
  }

  // The other scheme pages, the page of Assay and the concept pages are
  // picture-led in the same way: each scheme's story and anatomy, Assay's story,
  // and on a concept page a lead and a drawn picture in every section.
  {
    const shown = (sel) => page.$$eval(sel, (as) => as.filter((a) => a.getBoundingClientRect().height > 0).map((a) => a.id || a.dataset.case));
    for (const [id, set, sizes] of [
      ['sdith', 'SDitH3-L1-gf2-short', ['70 bytes', '147 bytes', '3,721 bytes']],
      ['slh-dsa', '256f', ['64 bytes', '128 bytes', '49,856 bytes']],
      ['lms', 'N24-H20-W8', ['52 bytes', '1,144 bytes', '2,092 bytes']],
      ['uov', 'uov-Is', ['66,576 bytes', '96 bytes']],
      ['mayo', 'MAYO_2', ['2,928 bytes', '239 bytes']],
    ]) {
      await page.goto(`${BASE}/schemes/${id}.html`, { waitUntil: 'networkidle' });
      if ((await shown('.story-act')).join() !== 'story-keys') fail(`${id} story: the first act shows alone at the start (got ${await shown('.story-act')})`);
      await page.click('.story .tab[data-tab="story-verify"]');
      if ((await shown('.story-act')).join() !== 'story-verify') fail(`${id} story: a tab shows its act alone (got ${await shown('.story-act')})`);
      if ((await page.$$eval('.story-step', (xs) => xs.filter((x) => !x.querySelector('figure.figure svg') || !x.querySelector('.step-blocks a')).length)) !== 0) fail(`${id} story: every step has a figure and names its blocks`);
      await page.selectOption('#anatomy-set', set);
      await page.waitForFunction((s) => document.getElementById('anatomy-cases').dataset.case === s, set, { timeout: 3000 }).catch(() => {});
      if ((await page.$eval('#anatomy-cases', (c) => c.dataset.case)) !== set) fail(`${id} anatomy: the chooser draws the chosen set`);
      const text = await page.$eval('#anatomy-cases', (c) => c.textContent);
      for (const size of sizes) if (!text.includes(size)) fail(`${id} anatomy: the chosen set's drawing does not give ${size}`);
      const bare = await page.$$eval('article.map-block', (as) => as.filter((a) => !a.querySelector('.block-fold .block-picture svg')).map((a) => a.id));
      if (bare.length) fail(`${id} blocks: ${bare.join(', ')} have no picture`);
    }

    await page.goto(`${BASE}/how-it-works.html`, { waitUntil: 'networkidle' });
    if ((await shown('.story-act')).join() !== 'story-problem') fail(`assay story: the first act shows alone at the start (got ${await shown('.story-act')})`);
    await page.click('.story .tab[data-tab="story-gates"]');
    if ((await shown('.story-act')).join() !== 'story-gates') fail(`assay story: a tab shows its act alone (got ${await shown('.story-act')})`);
    if ((await page.$$eval('.story-step', (xs) => xs.filter((x) => !x.querySelector('figure.figure svg')).length)) !== 0) fail('assay story: every step has a figure');
    const parts = await page.$$eval('article.map-block', (as) => as.filter((a) => !a.querySelector('.block-fold .block-picture svg')).map((a) => a.id));
    if (parts.length) fail(`assay parts: ${parts.join(', ')} have no picture`);

    for (const path of PAGES.filter((q) => q.startsWith('concepts/') && q !== 'concepts/index.html')) {
      await page.goto(`${BASE}/${path}`, { waitUntil: 'networkidle' });
      const r = await page.evaluate(() => {
        const sections = [...document.querySelectorAll('.concept-section')];
        const visible = (el) => el && el.getBoundingClientRect().height > 0;
        return {
          count: sections.length,
          bare: sections.filter((x) => !visible(x.querySelector('.section-lead')) || !visible(x.querySelector('.block-picture figure.figure svg'))).map((x) => x.id),
          // A matrix entry or any other figure text that is in the page but not painted.
          unpainted: [...document.querySelectorAll('.concept-section svg.diagram text')].filter((t) => t.textContent.trim() && getComputedStyle(t).fill === 'none').length,
          jumps: [...document.querySelectorAll('.page-jump a')].filter((a) => !document.getElementById(a.getAttribute('href').slice(1))).length,
        };
      });
      if (!r.count) fail(`${path}: no sections`);
      if (r.bare.length) fail(`${path}: sections ${r.bare.join(', ')} lack a lead or a drawn picture`);
      if (r.unpainted) fail(`${path}: ${r.unpainted} figure texts are not painted`);
      if (r.jumps) fail(`${path}: ${r.jumps} jump links lead nowhere`);
    }
    for (const path of ['index.html', 'schemes/index.html', 'concepts/index.html']) {
      await page.goto(`${BASE}/${path}`, { waitUntil: 'networkidle' });
      const noIcon = await page.$$eval('.card-pictured', (cs) => cs.filter((c) => { const i = c.querySelector('.card-head svg'); return !i || i.getBoundingClientRect().width < 16; }).length);
      const cards = await page.$$eval('.card-pictured', (cs) => cs.length);
      if (!cards || noIcon) fail(`${path}: ${cards} pictured cards, ${noIcon} without an icon`);
    }
  }

  // The header is the logo, the navigation and the theme switch, in one
  // row; on a phone the four entries fit without scrolling, with room to
  // spare for a browser whose text runs wider, and the switch is on screen.
  for (const width of [320, 360, 390, 768, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 } });
    const p = await ctx.newPage();
    for (const path of ['index.html', 'schemes/faest.html', ...PAGES.filter((q) => /^[a-z]{2,3}(-[a-z]+)?\/index\.html$/.test(q))]) {
      await p.goto(`${BASE}/${path}`, { waitUntil: 'networkidle' });
      const h = await p.evaluate(() => {
        const bar = document.querySelector('.site-header .container');
        const nav = bar.querySelector('.site-nav');
        const [n, b] = [nav.getBoundingClientRect(), bar.querySelector('.brand').getBoundingClientRect()];
        return {
          children: [...bar.children].map((c) => `${c.tagName.toLowerCase()}.${c.className}`).join(' '),
          height: document.querySelector('.site-header').getBoundingClientRect().height,
          scrolls: nav.scrollWidth > nav.clientWidth + 1,
          links: [...nav.querySelectorAll('a')].filter((a) => a.getBoundingClientRect().width > 0 && a.textContent.trim()).length,
          small: [...nav.querySelectorAll('a')].filter((a) => a.getBoundingClientRect().height < 44).length,
          spare: document.dir === 'rtl' ? b.left - n.right : n.left - b.right,
          toggle: (() => { const r = bar.querySelector('#theme-toggle').getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width, height: r.height }; })(),
        };
      });
      if (h.children !== 'a.brand nav.site-nav button.toggle theme-toggle') fail(`header ${width}px ${path}: holds ${h.children}, not the logo, the navigation and the theme switch alone`);
      if (h.spare < 12) fail(`header ${width}px ${path}: ${Math.round(h.spare)}px to spare beside the navigation, under 12`);
      if (h.toggle.left < 0 || h.toggle.right > width || h.toggle.width < 36 || h.toggle.height < 44) fail(`header ${width}px ${path}: the theme switch is ${Math.round(h.toggle.width)}×${Math.round(h.toggle.height)}px and ends at ${Math.round(h.toggle.right)}px`);
      if (h.height > 60) fail(`header ${width}px ${path}: ${Math.round(h.height)}px tall, more than one row`);
      if (h.scrolls) fail(`header ${width}px ${path}: the navigation does not fit its row`);
      if (h.links !== 4) fail(`header ${width}px ${path}: ${h.links} entries show, not four`);
      if (h.small) fail(`header ${width}px ${path}: ${h.small} entries are under 44px tall`);
    }
    await ctx.close();
  }

  // The language menu: closed at first, opens over the page without moving
  // it, offers every language as a target a thumb can hit, inside the
  // screen, and leads to the same page in that language. In Arabic the
  // page and its scenes start from the right.
  for (const width of [320, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 } });
    const p = await ctx.newPage();
    for (const [path, next, to] of [['start.html', 'ar', 'ar/start.html'], ['ar/start.html', 'zh-Hans', 'zh/start.html'], ['zh/schemes/index.html', 'en', 'schemes/index.html']]) {
      await p.goto(`${BASE}/${path}`, { waitUntil: 'networkidle' });
      const top = () => p.evaluate(() => document.querySelector('main').getBoundingClientRect().top + scrollY);
      const before = await top();
      if (await p.isVisible('.language-menu ul')) fail(`languages ${width}px ${path}: the menu is open at first`);
      await p.click('.language-menu > summary');
      if (Math.abs(await top() - before) > 0.5) fail(`languages ${width}px ${path}: opening the menu moves the page`);
      const bad = await p.$$eval('.language-menu a', (as) => as.filter((a) => { const r = a.getBoundingClientRect(); return r.height < 44 || r.left < 0 || r.right > innerWidth || document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) !== a; }).map((a) => a.lang));
      if (bad.length) fail(`languages ${width}px ${path}: ${bad.join(', ')} cannot be tapped`);
      await p.click(`.language-menu a[hreflang="${next}"]`);
      await p.waitForLoadState('networkidle');
      if (!p.url().endsWith(`/${to}`)) fail(`languages ${width}px ${path}: ${next} leads to ${p.url()}`);
    }
    await p.goto(`${BASE}/ar/start.html`, { waitUntil: 'networkidle' });
    const r = await p.evaluate(() => {
      const x = (c) => document.querySelector(`#figure-start-signature text.dg-column.dg-${c}-text`).getBoundingClientRect().left;
      return { dir: getComputedStyle(document.body).direction, logo: document.querySelector('.brand').getBoundingClientRect().left > innerWidth / 2, signerFirst: x('secret') > x('public') };
    });
    if (r.dir !== 'rtl' || !r.logo) fail(`${width}px ar: the page does not run from the right`);
    if (!r.signerFirst) fail(`${width}px ar: the signer's column is not the first from the right`);
    await ctx.close();
  }

  // The interactive figures speak the page's language, fit a phone, and work:
  // no text the language's strings translate is left in English.
  {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 800 } });
    const p = await ctx.newPage();
    for (const dir of ['es', 'zh', 'ar']) {
      const strings = (await import(`../js/i18n/${dir}.js`)).default;
      const english = Object.entries(strings).filter(([k, v]) => v !== k && !/[{]/.test(k) && k.length > 7).map(([k]) => k);
      for (const [concept, figure, act] of [['seed-trees', 'seed-tree', 'button.btn-primary'], ['group-actions', 'identification-round', 'button.btn-primary'], ['fiat-shamir', 'fiat-shamir', null], ['binary-fields', 'binary-field', null]]) {
        const path = `${dir}/concepts/${concept}.html`;
        await p.goto(`${BASE}/${path}`, { waitUntil: 'networkidle' });
        const box = p.locator(`[data-figure="${figure}"]`);
        if (!(await box.locator('input, button').count())) { fail(`${path}: the figure did not start`); continue; }
        if (act) await box.locator(act).first().click();
        const r = await box.evaluate((el) => ({ text: el.textContent, over: document.documentElement.scrollWidth - innerWidth }));
        const left = english.filter((k) => r.text.includes(k));
        if (left.length) fail(`${path}: the figure says "${left.join('", "')}" in English`);
        if (r.over > 0) fail(`320px ${path}: the page overflows by ${r.over}px`);
      }
    }
    await ctx.close();
  }

  // On the narrowest phone the small figures are whole: an eight-leaf tree,
  // a toy vector and an eight-column matrix do not scroll sideways. The
  // listing's table reads as cards, with each cell naming its column. On a
  // scheme page the Plain/Precise switch comes before the story it opens.
  {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 800 } });
    const p = await ctx.newPage();
    for (const [path, ids] of [['concepts/seed-trees.html', ['tree-figure', 'cover-figure']], ['concepts/syndrome-decoding.html', ['regular-figure']], ['concepts/binary-fields.html', ['polynomials-figure']]]) {
      await p.goto(`${BASE}/${path}`, { waitUntil: 'networkidle' });
      for (const id of ids) {
        const r = await p.evaluate((figure) => { const box = document.getElementById(figure)?.querySelector('.figure-scroll'); return box ? box.scrollWidth - box.clientWidth : null; }, id);
        if (r === null) fail(`320px ${path}: no figure ${id}`);
        else if (r > 1) fail(`320px ${path}: ${id} scrolls sideways by ${r}px`);
      }
    }
    await p.goto(`${BASE}/schemes/index.html`, { waitUntil: 'networkidle' });
    const t = await p.evaluate(() => {
      const wrap = document.querySelector('table.stacked').closest('.table-wrap');
      const cell = document.querySelector('table.stacked td');
      return { over: wrap.scrollWidth - wrap.clientWidth, label: getComputedStyle(cell, '::before').content, block: getComputedStyle(cell).display };
    });
    if (t.over > 1) fail(`320px schemes: the table scrolls sideways by ${t.over}px`);
    if (t.block !== 'block' || !/Family/.test(t.label)) fail(`320px schemes: a cell is not a labelled line of a card (${t.block}, ${t.label})`);
    await p.goto(`${BASE}/schemes/faest.html`, { waitUntil: 'networkidle' });
    const order = await p.evaluate(() => {
      const level = document.getElementById('reading-level');
      return { one: document.querySelectorAll('.reading-level').length, before: !!(level.compareDocumentPosition(document.getElementById('story')) & Node.DOCUMENT_POSITION_FOLLOWING), shown: level.getBoundingClientRect().height > 0 };
    });
    if (order.one !== 1 || !order.before || !order.shown) fail(`scheme page: one reading-level switch, shown, before the story (got ${JSON.stringify(order)})`);
    await ctx.close();
  }

  // Without script a scheme page reads top to bottom: every act of the
  // story, every line of the map, and no control that needs script.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, javaScriptEnabled: false });
    const p = await ctx.newPage();
    await p.goto(`${BASE}/schemes/faest.html`, { waitUntil: 'networkidle' });
    const r = await p.evaluate(() => {
      const shows = (e) => e.getBoundingClientRect().height > 0;
      return {
        acts: [...document.querySelectorAll('.story-act')].filter((a) => !shows(a)).length,
        headings: [...document.querySelectorAll('.story-act > h3')].filter((h) => h.getBoundingClientRect().width < 20).length,
        controls: [...document.querySelectorAll('.tabs, .pick, #reading-level, .theme-toggle, .map-info, .map-hint')].filter(shows).length,
        cases: [...document.querySelectorAll('#anatomy-cases svg.diagram')].filter(shows).length,
        sizes: document.querySelectorAll('.anatomy details table tbody tr').length,
        undrawn: [...document.querySelectorAll('svg.map-narrow .map-edge')].filter((e) => getComputedStyle(e).visibility !== 'visible').length,
        links: [...document.querySelectorAll('svg.map-narrow a.map-node')].filter((a) => !/^#/.test(a.getAttribute('href') ?? '')).length,
      };
    });
    if (r.acts) fail(`no-js: ${r.acts} acts of the story are hidden`);
    if (r.headings) fail(`no-js: ${r.headings} acts have no visible heading`);
    if (r.controls) fail(`no-js: ${r.controls} controls that need script show`);
    if (r.cases !== 1) fail(`no-js: ${r.cases} parameter sets are drawn in the anatomy, not one`);
    if (r.sizes !== 24) fail(`no-js: the table of sizes has ${r.sizes} rows, not one per parameter set and string`);
    if (r.undrawn) fail(`no-js: ${r.undrawn} lines of the map are not drawn`);
    if (r.links) fail(`no-js: ${r.links} boxes of the map are not links to their blocks`);
    await ctx.close();
  }

  await page.goto(`${BASE}/concepts/seed-trees.html`, { waitUntil: 'networkidle' });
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
    await page.selectOption('#seed-tree-rounds', '11');
    if (await page.locator('[data-figure="seed-tree"] [data-leaf]').count() !== 11) fail('seed tree: a truncated tree of 11 rounds draws 11 leaves');
  }
  const leafOnConcept = async () => {
    await page.goto(`${BASE}/concepts/seed-trees.html`, { waitUntil: 'networkidle' });
    if (await page.locator('[data-figure="seed-tree"] [data-leaf]').count() !== 16) fail('concepts: the seed tree mounts on its concept page');
  };
  await leafOnConcept();

  // The identification round: an honest prover always passes; a cheater
  // passes about half of 1,000 rounds.
  await page.goto(`${BASE}/concepts/group-actions.html`, { waitUntil: 'networkidle' });
  const round = page.locator('[data-figure="identification-round"]');
  if (await round.locator('.verdict').count() !== 1) fail('identification round: a first round is shown');
  else {
    if ((await round.locator('.verdict').textContent()) !== 'Accepted') fail('identification round: the honest prover is accepted');
    await round.getByRole('button', { name: 'Run 1,000 rounds' }).click();
    if (!/1000 of 1,000|1,000 of 1,000/.test(await round.locator('.readout').last().textContent())) fail('identification round: the honest prover passes all 1,000 rounds');
    await page.selectOption('#round-prover', 'cheat-0');
    await round.getByRole('button', { name: 'Run 1,000 rounds' }).click();
    const passed = Number((/(\d+) of 1,000/.exec(await round.locator('.readout').last().textContent()) ?? [])[1]);
    if (!(passed > 400 && passed < 600)) fail(`identification round: a cheater passes about half the rounds (got ${passed})`);
  }

  // Fiat–Shamir: one flipped bit changes the digest; the default parameters'
  // count is exact.
  await page.goto(`${BASE}/concepts/fiat-shamir.html`, { waitUntil: 'networkidle' });
  const fs = page.locator('[data-figure="fiat-shamir"]');
  if (await fs.locator('.digest').count() !== 2) fail('fiat-shamir: two digests are shown');
  else if (await fs.locator('.digest mark').count() < 40) fail('fiat-shamir: a flipped bit changes most of the digest');
  if (!/2\^150\.94/.test(await fs.locator('.readout').last().textContent())) fail('fiat-shamir: t = 128, w = 32, n = 3 counts 2^150.94 challenges');

  // Binary fields: FIPS 197's example.
  await page.goto(`${BASE}/concepts/binary-fields.html`, { waitUntil: 'networkidle' });
  const bf = page.locator('[data-figure="binary-field"]');
  if (!/0x57 · 0x83 = 0xc1/.test(await bf.locator('.readout').last().textContent())) fail('binary field: 57 · 83 = c1');
  await page.fill('#bf-b', '13');
  if (!/= 0xfe/.test(await bf.locator('.readout').last().textContent())) fail('binary field: 57 · 13 = fe');
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} smoke failure(s)`);
  process.exit(1);
}
console.log(`smoke: ${PAGES.length} pages, 9 configurations, print, a failed map script, the 404 page at depth, behaviour checks passed`);
