#!/usr/bin/env node
/* Draws the social preview image (content/site.json `image`, 1200 × 630 PNG)
   in headless Chromium and writes it to the site root. Run by hand when the
   design changes and commit the PNG; the build and CI never run it, because
   the result depends on the machine's fonts. site.test.mjs checks the file's
   size against content/site.json.

     node scripts/social-image.mjs      needs playwright-core or playwright */

import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = JSON.parse(await readFile(join(ROOT, 'content/site.json'), 'utf8'));
const { width, height, path } = site.image;

const require = createRequire(import.meta.url);
let chromium;
for (const name of ['playwright-core', 'playwright']) {
  try { ({ chromium } = require(name)); break; } catch { /* try the next */ }
}
if (!chromium) {
  console.error('playwright-core is not installed: npm install --no-save playwright-core');
  process.exit(2);
}

// The site's light theme (tokens from css/assay.css); the boxes are the four
// moves of an identification round, coloured by the diagram roles.
const box = (x, label, role) => `<g><rect x="${x}" y="430" width="200" height="84" rx="12" fill="#fff" stroke="${role}" stroke-width="3"/><text x="${x + 100}" y="481" text-anchor="middle" font-size="26" fill="#1b1d22">${label}</text></g>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif">
  <rect width="${width}" height="${height}" fill="#fbfaf7"/>
  <rect y="${height - 16}" width="${width}" height="16" fill="#2c5d8f"/>
  <g transform="translate(80 84) scale(3)"><path d="M16 2 28 9v14l-12 7-12-7V9z" fill="#2c5d8f"/><path d="m10 16.5 4 4 8-9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>
  <text x="200" y="152" font-size="64" font-weight="700" fill="#1b1d22">Assay, explained</text>
  <text x="80" y="268" font-size="36" fill="#1b1d22">Post-quantum signature schemes, drawn block by block,</text>
  <text x="80" y="318" font-size="36" fill="#1b1d22">with what has been checked by machine about each block.</text>
  ${box(80, 'Commit', '#2c5d8f')}
  <path d="M290 472h40" stroke="#4c515c" stroke-width="3"/>
  ${box(340, 'Challenge', '#7a5400')}
  <path d="M550 472h40" stroke="#4c515c" stroke-width="3"/>
  ${box(600, 'Response', '#2c5d8f')}
  <path d="M810 472h40" stroke="#4c515c" stroke-width="3"/>
  ${box(860, 'Verify', '#1d6b3a')}
</svg>`;

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
await page.setContent(`<!DOCTYPE html><html><body style="margin:0">${svg}</body></html>`);
await page.screenshot({ path: join(ROOT, path), clip: { x: 0, y: 0, width, height } });
await browser.close();
console.log(`wrote ${path}`);
