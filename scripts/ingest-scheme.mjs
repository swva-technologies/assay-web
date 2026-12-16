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

import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { ingestScheme } from './lib/scheme-ingest.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const flag = (name) => args.includes(name);
const positional = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--out', '--report', '--previous', '--dir', '--repository', '--commit'].includes(args[i - 1])));

let repository;
let commit;
const dir = opt('--dir');
if (dir) {
  repository = opt('--repository') ?? 'local';
  commit = opt('--commit') ?? '0'.repeat(40);
} else {
  [repository, commit] = positional;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? '') || !/^[0-9a-f]{40}$/.test(commit ?? '')) {
    console.error('usage: node scripts/ingest-scheme.mjs OWNER/REPO COMMIT [--out FILE] [--report FILE] [--previous FILE] [--offline]');
    process.exit(2);
  }
}
const previous = opt('--previous') ? JSON.parse(await readFile(opt('--previous'), 'utf8')) : null;
const { snapshot, report } = await ingestScheme({ repository, commit, dir, offline: flag('--offline') || Boolean(dir), previous });

if (opt('--out')) await writeFile(opt('--out'), `${JSON.stringify(snapshot, null, 2)}\n`);
if (opt('--report')) await writeFile(opt('--report'), report);
if (!opt('--out') && !opt('--report')) process.stdout.write(report);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
