#!/usr/bin/env node
/* Review records: a review is of a text, not of a page name. Each record
   (`provenance.reviewed` for a whole page, `reviewed` on a written block)
   names the commit of this repository whose text the reviewer read; this
   check fails when that text has changed since, so a page never says
   "reviewed" over words nobody reviewed. To re-review, read the changed text
   and record the new commit.

   Concept pages (content/concepts/) are checked the same way, section by
   section, and maps (content/maps/) block by block.

     node scripts/check-reviews.mjs     needs the repository's history
                                        (CI checks out with fetch-depth 0)

   What counts as the text: for a block, the block itself and the statements
   of the library claims it cites; for a page, the whole manifest. Review
   records, errata, and the line numbers and table wording that ground.mjs
   writes on claims are left out: recording a review or a correction is not a
   change to what was reviewed. A block's text includes the specification the
   page follows and the pins its claims resolve at. */

import { readFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** JSON with keys sorted, so equal data compares equal as text. */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/* Only these are left out, each where it lives: review records (on a block,
   and the page's), the page's errata, and what ground.mjs writes onto a claim
   (its declarations' lines and the table's wording). A key of the same name
   anywhere else (a flow node's text lines) is text and counts. */
const claimText = ({ lines, surface, ...rest }) => rest;
const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

/** A block's reviewed text: the block, with each claim it cites written out
    together with the repository and commit its declarations resolve at, and
    the specification its specRef points into; so moving a pin (which can
    change a theorem under an unchanged sentence) or the specification's
    version is a change to what was reviewed. */
export function blockText(block, library, m) {
  const sources = m.sources ?? {};
  const own = m.claims ?? {}; // a map's claims on its sources' theorems
  const claims = (block.claims ?? []).map((c) => (typeof c === 'string'
    ? (Object.hasOwn(own, c)
      ? { ...claimText(own[c]), at: sources[own[c].source] ?? null }
      : { ...claimText(library.claims[c] ?? { missing: c }), at: library.assay ?? null })
    : { ...claimText(c), at: (c.source === 'assay' ? library.assay : sources[c.source]) ?? null }));
  return canonical({ ...without(block, 'reviewed'), claims, specification: m.specification ?? null });
}

/** A page's reviewed text: the manifest, its blocks as blockText. */
function pageText(m, library) {
  return canonical({
    ...without(m, 'errata', 'blocks', 'provenance'),
    provenance: without(m.provenance ?? {}, 'reviewed'),
    blocks: m.blocks.map((b) => JSON.parse(blockText(b, library, m))),
  });
}

/** A concept page read as a manifest: its sections are its blocks, and
    the references its sections follow stand where a scheme's specification
    does, so a new reference version is a change to every reviewed section. */
export const conceptAsManifest = ({ sections, references, ...rest }) => ({ ...rest, blocks: sections ?? [], specification: references ?? null });

/** A map read as a manifest: a block's claims are those its goals and its
    context cite, so a change to a cited claim is a change to the block. */
export const mapAsManifest = (m) => ({
  ...m,
  blocks: (m.blocks ?? []).map((b) => ({ ...b, claims: [...(b.context ?? []), ...(b.goals ?? []).flatMap((g) => g.establishedBy ?? [])] })),
});

/** Problems with the review records of one manifest (or, with `adapt`, of a
    page read as one), given a way to read a file at a commit (null when it
    does not exist there). */
export function checkManifestReviews(path, m0, library, at, adapt = (x) => x) {
  const m = adapt(m0);
  const problems = [];
  const records = [];
  if (m.provenance?.reviewed) records.push(['the page', m.provenance.reviewed, null]);
  for (const b of m.blocks) if (b.reviewed) records.push([`block ${b.id}`, b.reviewed, b]);
  for (const [what, r, block] of records) {
    const then = at(r.commit, path);
    const lib = at(r.commit, 'content/assay.json');
    if (then === null || lib === null) { problems.push(`${path}: ${what} was reviewed at ${r.commit}, where the file does not exist (or the commit is not in this history)`); continue; }
    const [mThen, libThen] = [adapt(JSON.parse(then)), JSON.parse(lib)];
    if (block) {
      const b = mThen.blocks?.find((x) => x.id === block.id);
      if (!b || blockText(b, libThen, mThen) !== blockText(block, library, m)) problems.push(`${path}: ${what} has changed since it was reviewed at ${r.commit.slice(0, 7)}; re-review it, then record the new commit`);
    } else if (pageText(mThen, libThen) !== pageText(m, library)) {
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
  for (const name of (await readdir(join(ROOT, 'content/schemes')).catch((e) => (e.code === 'ENOENT' ? [] : Promise.reject(e)))).filter((n) => n.endsWith('.json')).sort()) {
    const path = `content/schemes/${name}`;
    const r = checkManifestReviews(path, JSON.parse(await readFile(join(ROOT, path), 'utf8')), library, at);
    problems.push(...r.problems);
    records += r.records;
  }
  for (const name of (await readdir(join(ROOT, 'content/concepts'))).filter((n) => n.endsWith('.json')).sort()) {
    const path = `content/concepts/${name}`;
    const r = checkManifestReviews(path, JSON.parse(await readFile(join(ROOT, path), 'utf8')), library, at, conceptAsManifest);
    problems.push(...r.problems);
    records += r.records;
  }
  const maps = await readdir(join(ROOT, 'content/maps')).catch(() => []);
  for (const name of maps.filter((n) => n.endsWith('.json')).sort()) {
    const path = `content/maps/${name}`;
    const r = checkManifestReviews(path, JSON.parse(await readFile(join(ROOT, path), 'utf8')), library, at, mapAsManifest);
    problems.push(...r.problems);
    records += r.records;
  }
  if (problems.length) {
    console.error(`Review records do not match the reviewed text:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`${records} review records match the text they reviewed`);
}
