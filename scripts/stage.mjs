#!/usr/bin/env node
/* Copies the published files (scripts/lib/publish.mjs) into a fresh folder,
   for the deploy workflow to upload. Refuses a folder that already exists, so
   nothing stale is ever deployed alongside them.

     node scripts/stage.mjs _site */

import { copyFile, mkdir, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from './build.mjs';
import { publishedFiles } from './lib/publish.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = process.argv[2];
if (!target) {
  console.error('usage: node scripts/stage.mjs <new folder>');
  process.exit(2);
}
if (await stat(target).catch(() => null)) {
  console.error(`${target} already exists`);
  process.exit(1);
}
const files = await publishedFiles(ROOT, (await buildSite()).map(([p]) => p));
for (const f of files) {
  await mkdir(dirname(join(target, f)), { recursive: true });
  await copyFile(join(ROOT, f), join(target, f));
}
console.log(`staged ${files.length} files in ${target}`);
