#!/usr/bin/env node
/* The ingest of a scheme repository (plan §5) and the author's feedback
   report (plan §1.3): a repository made from Assay's template, at one
   commit, read as data. Nothing is built and nothing of the repository is
   run; only its files are read.

     node scripts/ingest-scheme.mjs OWNER/REPO COMMIT [options]
     node scripts/ingest-scheme.mjs --dir PATH [options]   a local copy (fixtures, a working tree)

   Options:
     --out FILE        write the derived snapshot (JSON)
     --report FILE     write the feedback report (Markdown); with neither
                       --out nor --report, the report goes to standard output
     --previous FILE   an earlier snapshot of the same repository: report
                       what changed since (drift)
     --offline         ask GitHub for nothing (no gate results, no Assay
                       toolchain comparison)
   In GitHub Actions the report is also appended to the job summary
   ($GITHUB_STEP_SUMMARY).

   With OWNER/REPO the repository is fetched anonymously, so only a public
   repository can be read. */

import { readFile, writeFile, readdir, appendFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { checkout } from './lib/git.mjs';
import { gateResults, fileAt } from './lib/github.mjs';
import { parseGateSteps } from './lib/ingest.mjs';
import { deriveScheme, drift, ASSAY_REPOSITORY } from './lib/scheme-repo.mjs';
import { feedbackReport } from './lib/report.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const flag = (name) => args.includes(name);
const positional = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--out', '--report', '--previous', '--dir'].includes(args[i - 1])));

/* Only what deriveScheme reads: the lakefile, manifest and toolchain, docs/,
   scripts/, the workflows, and Lean files. Nothing under .lake/. */
const WANTED = (p) => !p.startsWith('.lake/') && (/^(lakefile\.lean|lake-manifest\.json|lean-toolchain)$/.test(p)
  || /^docs\/[^/]+\.md$/.test(p) || /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p) || p.endsWith('.lean'));
const MAX_BYTES = 2_000_000; // a single file larger than this is not source to read

async function readTree(dir, base = dir, out = new Map()) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    const rel = relative(base, p).split('\\').join('/');
    if (e.isDirectory()) {
      if (e.name === '.git' || e.name === '.lake' || e.name === 'node_modules') continue;
      await readTree(p, base, out);
    } else if (e.isFile() && WANTED(rel)) {
      const text = await readFile(p, 'utf8');
      if (text.length <= MAX_BYTES) out.set(rel, text);
    }
  }
  return out;
}

let repository;
let commit;
let files;
const dir = opt('--dir');
if (dir) {
  repository = opt('--repository') ?? 'local';
  commit = opt('--commit') ?? '0'.repeat(40);
  files = await readTree(dir);
} else {
  [repository, commit] = positional;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? '') || !/^[0-9a-f]{40}$/.test(commit ?? '')) {
    console.error('usage: node scripts/ingest-scheme.mjs OWNER/REPO COMMIT [--out FILE] [--report FILE] [--previous FILE] [--offline]');
    process.exit(2);
  }
  const co = await checkout(repository, commit);
  try { files = await readTree(co.dir); } finally { await co.cleanup(); }
}

const derived = deriveScheme({ repository, commit, files });
let ci = null;
let assayToolchain = null;
if (!flag('--offline') && !dir && derived.assay) {
  const gates = await fileAt(ASSAY_REPOSITORY, derived.assay.rev, '.github/workflows/assay-gates.yml');
  if (gates) ci = await gateResults(repository, commit, parseGateSteps(gates));
  assayToolchain = await fileAt(ASSAY_REPOSITORY, derived.assay.rev, 'lean-toolchain');
}
const previous = opt('--previous') ? JSON.parse(await readFile(opt('--previous'), 'utf8')) : null;
if (previous && previous.repository !== repository) throw new Error(`--previous is a snapshot of ${previous.repository}, not ${repository}`);
const report = feedbackReport(derived, { assayToolchain, toolchain: files.get('lean-toolchain') ?? null, ci, drift: drift(previous, derived) });

if (opt('--out')) await writeFile(opt('--out'), `${JSON.stringify({ ...derived, ci }, null, 2)}\n`);
if (opt('--report')) await writeFile(opt('--report'), report);
if (!opt('--out') && !opt('--report')) process.stdout.write(report);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
