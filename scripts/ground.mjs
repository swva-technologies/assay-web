#!/usr/bin/env node
/* Grounding: every result this site cites must be a declaration that exists,
   in the module it is cited from, at the commit it is cited at.

     node scripts/ground.mjs                  check, cloning each source repository
     node scripts/ground.mjs --write          also record each declaration's line
     ASSAY_DIR=../assay node scripts/ground.mjs   use a local checkout of Assay
                                               (it must be at the pinned commit)

   Sources are cloned anonymously over https at their pinned commit, so a
   source that is not public fails here: the site cites published code only.
   Lines are written into content/ so links land on the declaration; run the
   build afterwards. Needs git and network access; CI runs it. */

import { readFile, writeFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { declarationLine } from './lib/lean.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WRITE = process.argv.includes('--write');
const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

async function checkout(repository, commit) {
  if (repository === 'swva-technologies/assay' && process.env.ASSAY_DIR) {
    const head = git(['rev-parse', 'HEAD'], process.env.ASSAY_DIR);
    if (head !== commit) throw new Error(`ASSAY_DIR is at ${head}, the site pins ${commit}`);
    return { dir: process.env.ASSAY_DIR, cleanup: async () => {} };
  }
  const dir = await mkdtemp(join(tmpdir(), 'ground-'));
  git(['init', '-q'], dir);
  git(['-c', 'credential.helper=', 'fetch', '-q', '--depth', '1', `https://github.com/${repository}.git`, commit], dir);
  git(['checkout', '-q', 'FETCH_HEAD'], dir);
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

const files = [['content/assay.json', JSON.parse(await readFile(join(ROOT, 'content/assay.json'), 'utf8'))]];
for (const name of (await readdir(join(ROOT, 'content/schemes'))).filter((n) => n.endsWith('.json')).sort()) {
  files.push([`content/schemes/${name}`, JSON.parse(await readFile(join(ROOT, 'content/schemes', name), 'utf8'))]);
}
const library = files[0][1];

// Every claim, with the source it is cited from.
const work = [];
for (const [, claim] of Object.entries(library.claims)) work.push({ claim, source: library.assay });
for (const [path, m] of files.slice(1)) {
  const sources = { assay: library.assay, ...(m.sources ?? {}) };
  for (const b of m.blocks) for (const c of b.claims ?? []) if (typeof c === 'object') work.push({ claim: c, source: sources[c.source], path });
}

const problems = [];
const bySource = new Map();
for (const item of work) {
  const key = `${item.source.repository}@${item.source.commit}`;
  if (!bySource.has(key)) bySource.set(key, []);
  bySource.get(key).push(item);
}
for (const [key, items] of bySource) {
  const [repository, commit] = key.split('@');
  let co;
  try {
    co = await checkout(repository, commit);
  } catch (error) {
    problems.push(`${key}: cannot fetch (${error.message.split('\n')[0]}); cited sources must be public`);
    continue;
  }
  try {
    for (const { claim } of items) {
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
  console.log('lines written; now run node scripts/build.mjs');
}
console.log(`${work.length} claims grounded`);
