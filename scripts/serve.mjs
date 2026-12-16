#!/usr/bin/env node
/* A local server that behaves like the published site: the published files
   only (scripts/lib/publish.mjs), under the site's path from content/site.json
   (/assay-web/), a folder's index.html for the folder, and 404.html with
   status 404 for anything else, as GitHub Pages does. Query strings (the
   asset versions) are ignored. Node's standard library only.

     node scripts/serve.mjs              http://127.0.0.1:4180/assay-web/
     PORT=8000 node scripts/serve.mjs */

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from './build.mjs';
import { publishedFiles, CONTENT_TYPES } from './lib/publish.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = JSON.parse(await readFile(join(ROOT, 'content/site.json'), 'utf8'));
const BASE = new URL(site.url).pathname;
const PORT = Number(process.env.PORT || 4180);
// Read once at start: a rebuild needs a restart, as a deploy would.
const published = new Set(await publishedFiles(ROOT, (await buildSite()).map(([p]) => p)));

createServer(async (req, res) => {
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { path = ''; }
  if (path === '/' && BASE !== '/') {
    res.writeHead(302, { Location: BASE }).end();
    return;
  }
  let file = path.startsWith(BASE) ? path.slice(BASE.length) : null;
  if (file !== null && (file === '' || file.endsWith('/'))) file += 'index.html';
  const found = file !== null && published.has(file);
  const served = found ? file : '404.html';
  res.writeHead(found ? 200 : 404, { 'Content-Type': CONTENT_TYPES[extname(served)] ?? 'application/octet-stream' });
  res.end(req.method === 'HEAD' ? undefined : await readFile(join(ROOT, served)));
}).listen(PORT, '127.0.0.1', () => console.log(`serving http://127.0.0.1:${PORT}${BASE}`));
