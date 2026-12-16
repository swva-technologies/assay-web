/* What the site publishes: exactly these files, and nothing else from the
   repository (no content/, scripts/, docs/ or dotfiles). The deploy workflow
   copies them (scripts/stage.mjs) and the local server serves them
   (scripts/serve.mjs), so a preview shows what a deploy will. */

import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

/** Files at the site root that are published as they are. */
export const ROOT_FILES = ['favicon.svg', 'favicon.png', 'apple-touch-icon.png', 'social.png', 'robots.txt', 'sitemap.xml'];
/** Folders published whole (their .css, .js and .png files). */
export const ASSET_DIRS = ['css', 'js', 'images'];

async function walk(root, dir, out) {
  for (const e of await readdir(join(root, dir), { withFileTypes: true })) {
    const path = `${dir}/${e.name}`;
    if (e.isDirectory()) await walk(root, path, out);
    else if (/\.(css|js|png)$/.test(e.name)) out.push(path);
  }
  return out;
}

/** Every published path, relative to the site root, sorted. `pages` is the
    list of built page paths (build.mjs buildSite). */
export async function publishedFiles(root, pages) {
  const assets = [];
  for (const d of ASSET_DIRS) await walk(root, d, assets);
  return [...new Set([...pages, ...ROOT_FILES, ...assets])].sort();
}

export const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};
