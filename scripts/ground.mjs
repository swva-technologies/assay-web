#!/usr/bin/env node
/* Grounding: every result this site cites must be a declaration that exists,
   in the module it is cited from, at the commit it is cited at; and every
   result cited from Assay must carry the status Assay's own API table
   (docs/API_SURFACE.md at the same commit) gives it, never a stronger one
   (scripts/lib/api-surface.mjs).

     node scripts/ground.mjs                  check, cloning each source repository
     node scripts/ground.mjs --write          also record each declaration's line
     ASSAY_DIR=../assay node scripts/ground.mjs   use a local checkout of Assay
                                               (it must be at the pinned commit)

   Sources are cloned anonymously over https at their pinned commit, so a
   source that is not public fails here: the site cites published code only.
   --write records each declaration's line, so links land on it, and the
   table's own status words (`surface`), which the page shows beside the
   chip; without --write, a recorded line or status that no longer matches
   fails, so a change under the pin is never published unread. Run the build
   afterwards. Needs git and network access; CI runs it. */

import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { declarationLine } from './lib/lean.mjs';
import { checkout } from './lib/git.mjs';
import { parseApiSurface, crossCheck } from './lib/api-surface.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WRITE = process.argv.includes('--write');
const checkoutAt = (repository, commit) => checkout(repository, commit,
  repository === 'swva-technologies/assay' ? process.env.ASSAY_DIR : undefined);

const files = [['content/assay.json', JSON.parse(await readFile(join(ROOT, 'content/assay.json'), 'utf8'))]];
for (const name of (await readdir(join(ROOT, 'content/schemes')).catch((e) => (e.code === 'ENOENT' ? [] : Promise.reject(e)))).filter((n) => n.endsWith('.json')).sort()) {
  files.push([`content/schemes/${name}`, JSON.parse(await readFile(join(ROOT, 'content/schemes', name), 'utf8'))]);
}
const firstMap = files.length;
for (const name of (await readdir(join(ROOT, 'content/maps'))).filter((n) => n.endsWith('.json')).sort()) {
  const m = JSON.parse(await readFile(join(ROOT, 'content/maps', name), 'utf8'));
  if (m.claims || m.sources) files.push([`content/maps/${name}`, m]);
}
const library = files[0][1];

// Every claim, with the source it is cited from.
const work = [];
for (const [, claim] of Object.entries(library.claims)) work.push({ claim, source: library.assay });
for (const [path, m] of files.slice(1, firstMap)) {
  const sources = { assay: library.assay, ...(m.sources ?? {}) };
  for (const b of m.blocks) for (const c of b.claims ?? []) if (typeof c === 'object') work.push({ claim: c, source: sources[c.source], path });
}
// A map's own claims: results of its source repositories, cited by id.
for (const [path, m] of files.slice(firstMap)) {
  for (const [id, c] of Object.entries(m.claims ?? {})) {
    const source = m.sources?.[c.source];
    if (!source) { console.error(`${path}: claim ${id} cites source ${c.source}, which the map does not list`); process.exit(1); }
    work.push({ claim: c, source, path });
  }
}

const problems = [];
const bySource = new Map();
for (const item of work) {
  const key = `${item.source.repository}@${item.source.commit}`;
  if (!bySource.has(key)) bySource.set(key, []);
  bySource.get(key).push(item);
}
// Every declared source is fetched anonymously, cited or not: declaring one
// lets a page name and link it (scripts/test/site.test.mjs), so declaring is
// a claim that it is public.
for (const [, m] of files.slice(1)) {
  for (const s of Object.values(m.sources ?? {})) {
    const key = `${s.repository}@${s.commit}`;
    if (!bySource.has(key)) bySource.set(key, []);
  }
}
for (const [key, items] of bySource) {
  const [repository, commit] = key.split('@');
  let co;
  try {
    co = await checkoutAt(repository, commit);
  } catch (error) {
    problems.push(`${key}: cannot fetch (${error.message.split('\n')[0]}); cited sources must be public`);
    continue;
  }
  if (items.length === 0) continue; // declared, fetched, and cited nowhere
  try {
    // The repository's API table at the same commit: the status of every
    // headline. Assay names its table in content/assay.json; a source
    // repository names its own (statusSource), else docs/API_SURFACE.md, the
    // layout of Assay's scheme template.
    let table = null;
    const statusSource = repository === library.assay.repository ? library.assay.statusSource : (items[0].source.statusSource ?? 'docs/API_SURFACE.md');
    try {
      table = parseApiSurface(await readFile(join(co.dir, statusSource), 'utf8'));
    } catch {
      problems.push(`${key}: no status table ${statusSource}; a cited repository must give each result's status`);
    }
    // Assay's table is long; a short one means its layout moved. A source's
    // table may be short, and each cited row is checked below either way.
    if (table && repository === library.assay.repository && table.length < 20) problems.push(`${key}: ${statusSource} has ${table.length} rows; has its format changed?`);
    for (const { claim } of items) {
      if (table) {
        const { problems: statusProblems, surface } = crossCheck(claim, table);
        problems.push(...statusProblems.map((p) => `${key}: ${p}`));
        if (WRITE) claim.surface = surface;
        else if (JSON.stringify(claim.surface ?? {}) !== JSON.stringify(surface)) {
          problems.push(`${key}: the table words the status of ${claim.declarations.join(', ')} differently from what content/ records; re-read it, then run ground.mjs --write`);
        }
      }
      let src;
      try { src = await readFile(join(co.dir, claim.module), 'utf8'); } catch {
        problems.push(`${key}: no module ${claim.module}`);
        continue;
      }
      const lines = {};
      for (const d of claim.declarations) {
        const line = declarationLine(src, d);
        if (!line) problems.push(`${key}: ${d} is not declared in ${claim.module}`);
        else lines[d] = line;
      }
      if (WRITE) claim.lines = lines;
      else if (JSON.stringify(claim.lines ?? {}) !== JSON.stringify(lines)) problems.push(`${key}: the recorded lines of ${claim.declarations.join(', ')} are stale; run ground.mjs --write`);
    }
  } finally {
    await co.cleanup();
  }
  console.log(`${key}: ${items.length} claims checked`);
}

if (problems.length) {
  console.error(`Grounding failed:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
if (WRITE) {
  for (const [path, data] of files) await writeFile(join(ROOT, path), `${JSON.stringify(data, null, 2)}\n`);
  console.log('lines and table statuses written; now run node scripts/build.mjs');
}
console.log(`${work.length} claims grounded`);
