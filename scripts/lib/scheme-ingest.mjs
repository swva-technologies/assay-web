/* One ingest of a scheme repository (plan §5): read its files at a commit,
   derive the snapshot (scripts/lib/scheme-repo.mjs), ask GitHub how its
   gates ended, and write the author's feedback report. Shared by
   scripts/ingest-scheme.mjs, scripts/submissions.mjs and
   scripts/draft-map.mjs. Nothing of the repository is built or run; only
   its files are read. */

import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { checkout } from './git.mjs';
import { gateResults, fileAt } from './github.mjs';
import { parseGateSteps } from './ingest.mjs';
import { deriveScheme, drift, ASSAY_REPOSITORY } from './scheme-repo.mjs';
import { feedbackReport } from './report.mjs';

/* Only what deriveScheme reads: the lakefile, manifest and toolchain, docs/,
   scripts/, the workflows, and Lean files. Nothing under .lake/. */
const WANTED = (p) => !p.startsWith('.lake/') && (/^(lakefile\.lean|lake-manifest\.json|lean-toolchain)$/.test(p)
  || /^docs\/[^/]+\.md$/.test(p) || /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p) || p.endsWith('.lean'));
const MAX_BYTES = 2_000_000; // a single file larger than this is not source to read
const MAX_FILES = 5_000; // nor is a tree with more files than this to read

/** The files deriveScheme reads, under `dir`, as path → text. Symbolic
    links are not followed. */
export async function readTree(dir, base = dir, out = new Map()) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    const rel = relative(base, p).split('\\').join('/');
    if (e.isDirectory()) {
      if (e.name === '.git' || e.name === '.lake' || e.name === 'node_modules') continue;
      await readTree(p, base, out);
    } else if (e.isFile() && WANTED(rel)) {
      if (out.size >= MAX_FILES) throw new Error(`more than ${MAX_FILES} files to read`);
      const text = await readFile(p, 'utf8');
      if (text.length <= MAX_BYTES) out.set(rel, text);
    }
  }
  return out;
}

/** The snapshot (with `ci`, the gates' results, or null) and the report of
    `repository` at `commit`. With `dir`, a local copy is read instead of a
    fresh anonymous checkout; `offline` asks GitHub for nothing. */
export async function ingestScheme({ repository, commit, dir = null, offline = false, previous = null }) {
  let files;
  if (dir) files = await readTree(dir);
  else {
    const co = await checkout(repository, commit);
    try { files = await readTree(co.dir); } finally { await co.cleanup(); }
  }
  const derived = deriveScheme({ repository, commit, files });
  let ci = null;
  let assayToolchain = null;
  if (!offline && derived.assay) {
    const gates = await fileAt(ASSAY_REPOSITORY, derived.assay.rev, '.github/workflows/assay-gates.yml');
    if (gates) ci = await gateResults(repository, commit, parseGateSteps(gates));
    assayToolchain = await fileAt(ASSAY_REPOSITORY, derived.assay.rev, 'lean-toolchain');
  }
  if (previous && previous.repository !== repository) throw new Error(`the previous snapshot is of ${previous.repository}, not ${repository}`);
  const report = feedbackReport(derived, { assayToolchain, toolchain: files.get('lean-toolchain') ?? null, ci, drift: drift(previous, derived) });
  return { snapshot: { ...derived, ci }, report };
}
