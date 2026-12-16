#!/usr/bin/env node
/* Review records: a review is of a text, not of a page name. Each record
   (`provenance.reviewed` for a whole page, `reviewed` on a written block)
   names the commit of this repository whose text the reviewer read; this
   check fails when that text has changed since, so a page never says
   "reviewed" over words nobody reviewed. To re-review, read the changed text
   and record the new commit.

     node scripts/check-reviews.mjs     needs the repository's history
                                        (CI checks out with fetch-depth 0)

   What counts as the text: for a block, the block itself and the statements
   of the library claims it cites; for a page, the whole manifest. Review
   records, errata, and the line numbers and table wording that ground.mjs
   writes are left out: recording a review or a correction is not a change to
   what was reviewed. */

import { readFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** JSON with keys sorted and the given keys dropped at every depth. */
export function canonical(value, drop = []) {
  if (Array.isArray(value)) return `[${value.map((v) => canonical(v, drop)).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter((k) => !drop.includes(k)).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k], drop)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

const DROP = ['reviewed', 'errata', 'lines', 'surface'];

/** A block's reviewed text: the block, with each claim it cites written out
    together with the repository and commit its declarations resolve at, so
    moving a pin (which can change a theorem under an unchanged sentence) is
    a change to what was reviewed. */
export function blockText(block, library, sources = {}) {
  const claims = (block.claims ?? []).map((c) => (typeof c === 'string'
    ? { ...(library.claims[c] ?? { missing: c }), at: library.assay ?? null }
    : { ...c, at: (c.source === 'assay' ? library.assay : sources[c.source]) ?? null }));
  return canonical({ ...block, claims }, DROP);
}

/** Problems with the review records of one manifest, given a way to read a
    file at a commit (null when it does not exist there). */
export function checkManifestReviews(path, m, library, at) {
  const problems = [];
  const records = [];
  if (m.provenance?.reviewed) records.push(['the page', m.provenance.reviewed, null]);
  for (const b of m.blocks) if (b.reviewed) records.push([`block ${b.id}`, b.reviewed, b]);
  for (const [what, r, block] of records) {
    const then = at(r.commit, path);
    const lib = at(r.commit, 'content/assay.json');
    if (then === null || lib === null) { problems.push(`${path}: ${what} was reviewed at ${r.commit}, where the file does not exist (or the commit is not in this history)`); continue; }
    const [mThen, libThen] = [JSON.parse(then), JSON.parse(lib)];
    if (block) {
      const b = mThen.blocks?.find((x) => x.id === block.id);
      if (!b || blockText(b, libThen, mThen.sources) !== blockText(block, library, m.sources)) problems.push(`${path}: ${what} has changed since it was reviewed at ${r.commit.slice(0, 7)}; re-review it, then record the new commit`);
    } else if (canonical({ ...mThen, blocks: mThen.blocks.map((b) => JSON.parse(blockText(b, libThen, mThen.sources))) }, DROP) !== canonical({ ...m, blocks: m.blocks.map((b) => JSON.parse(blockText(b, library, m.sources))) }, DROP)) {
      problems.push(`${path}: the page has changed since it was reviewed at ${r.commit.slice(0, 7)}; re-review it, then record the new commit`);
    }
  }
  return { problems, records: records.length };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const at = (commit, path) => {
    try { return git('show', `${commit}:${path}`); } catch { return null; }
  };
  const library = JSON.parse(await readFile(join(ROOT, 'content/assay.json'), 'utf8'));
  const problems = [];
  let records = 0;
  for (const name of (await readdir(join(ROOT, 'content/schemes'))).filter((n) => n.endsWith('.json')).sort()) {
    const path = `content/schemes/${name}`;
    const r = checkManifestReviews(path, JSON.parse(await readFile(join(ROOT, path), 'utf8')), library, at);
    problems.push(...r.problems);
    records += r.records;
  }
  if (problems.length) {
    console.error(`Review records do not match the reviewed text:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`${records} review records match the text they reviewed`);
}
