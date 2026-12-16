#!/usr/bin/env node
/* The ingest (plan §5): Assay at the pinned commit, read as data, into
   content/derived/assay.json. The build reads that snapshot and nothing
   else, so a page never depends on the network; this script is the one
   place the snapshot is made, and it is never edited by hand.

     node scripts/ingest.mjs                      write the snapshot
     node scripts/ingest.mjs --check              fail if it would change
     ASSAY_DIR=../assay node scripts/ingest.mjs   use a local checkout (at the pin)

   What it reads, at content/assay.json's commit:
   - every module under Assay/: imports, docstring, declaration count;
   - the framework's other files (template/, gates/, differential/,
     .github/workflows/): Lean imports, the workflows they call, and each
     file's leading comment;
   - the layers of scripts/check_layering.sh;
   - the steps of .github/workflows/assay-gates.yml, and how each step ended
     in Assay's own CI run at that commit (the public GitHub API, read only;
     GITHUB_TOKEN is used when set);
   - the scheme contract of template/docs/PLAN.md.
   Needs git and network access; CI runs --check. */

import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { checkout } from './lib/git.mjs';
import { DERIVED_SCHEMA_ID, deriveModule, deriveFile, isTracked, TRACKED, parseLayering, parseGateSteps, parseContract } from './lib/ingest.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'content/derived/assay.json');
const CHECK = process.argv.includes('--check');
const GATES_WORKFLOW = '.github/workflows/assay-gates.yml';

async function filesUnder(dir, base, keep) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = join(dir, e.name);
    const rel = relative(base, p).split('\\').join('/');
    if (e.isDirectory()) out.push(...await filesUnder(p, base, keep));
    else if (e.isFile() && keep(rel)) out.push(rel);
  }
  return out.sort();
}

/* The public GitHub API, read only: with GITHUB_TOKEN when set (CI), else
   through the gh command line when it is installed and signed in, else
   anonymously (a low rate limit). */
async function github(path) {
  if (!process.env.GITHUB_TOKEN) {
    try {
      return JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    } catch { /* no gh, or not signed in: ask anonymously */ }
  }
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'assay-web-ingest' };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/${path}`, { headers });
  if (!res.ok) throw new Error(`GitHub API ${path}: ${res.status}`);
  return res.json();
}

/* How each gate step ended in the run of the gates at `commit`: the check
   run of a GitHub Actions job whose steps include the gates' steps. */
async function gateResults(repository, commit, steps) {
  const runs = (await github(`repos/${repository}/commits/${commit}/check-runs?per_page=100`)).check_runs
    .filter((r) => r.app?.slug === 'github-actions' && r.status === 'completed');
  const names = new Set(steps.map((s) => s.name));
  for (const r of runs) {
    const job = await github(`repos/${repository}/actions/jobs/${r.id}`);
    const ran = (job.steps ?? []).filter((s) => names.has(s.name));
    if (ran.length < names.size / 2) continue;
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+\/job\/\d+$/.test(job.html_url)) throw new Error(`unexpected job url ${job.html_url}`);
    return {
      job: r.name,
      url: job.html_url,
      steps: steps.map((s) => ({ name: s.name, conclusion: ran.find((x) => x.name === s.name)?.conclusion ?? 'not run' })),
    };
  }
  throw new Error(`no run of the gates at ${repository}@${commit}`);
}

const library = JSON.parse(await readFile(join(ROOT, 'content/assay.json'), 'utf8'));
const { repository, commit } = library.assay;
const co = await checkout(repository, commit, process.env.ASSAY_DIR);
let derived;
try {
  const read = (p) => readFile(join(co.dir, p), 'utf8');
  const paths = (await filesUnder(join(co.dir, 'Assay'), co.dir, (p) => p.endsWith('.lean'))).concat('Assay.lean').sort();
  const modules = [];
  for (const p of paths) modules.push(deriveModule(p, await read(p)));
  const files = [];
  for (const t of TRACKED) for (const p of await filesUnder(join(co.dir, t), co.dir, isTracked)) files.push(deriveFile(p, await read(p), repository));
  const layers = parseLayering(await read('scripts/check_layering.sh'));
  const steps = parseGateSteps(await read(GATES_WORKFLOW));
  const contract = parseContract(await read('template/docs/PLAN.md'));
  if (layers.length < 3 || steps.length < 5 || contract.length < 5) throw new Error('a source has changed shape: layers, gate steps or contract rows are missing');
  derived = {
    schema: DERIVED_SCHEMA_ID,
    repository,
    commit,
    sources: { layering: 'scripts/check_layering.sh', gates: GATES_WORKFLOW, contract: 'template/docs/PLAN.md' },
    modules,
    files,
    layers,
    gates: { steps, ci: await gateResults(repository, commit, steps) },
    contract,
  };
} finally {
  await co.cleanup();
}

const text = `${JSON.stringify(derived, null, 2)}\n`;
if (CHECK) {
  const committed = await readFile(OUT, 'utf8').catch(() => '');
  if (committed !== text) {
    console.error('content/derived/assay.json is stale: run node scripts/ingest.mjs, then the build');
    process.exit(1);
  }
  console.log(`content/derived/assay.json matches ${repository}@${commit.slice(0, 7)}`);
} else {
  await writeFile(OUT, text);
  console.log(`wrote content/derived/assay.json: ${derived.modules.length} modules, ${derived.files.length} other files, ${derived.layers.length} layers, ${derived.gates.steps.length} gate steps`);
}
