#!/usr/bin/env node
/* The submissions (plan §7): for each pointer content/submissions/<id>.json,
   the ingest of its repository at its commit, which writes the snapshot the
   scheme's map is joined with and the author's feedback report.

     node scripts/submissions.mjs --write          write content/derived/<id>.json
     node scripts/submissions.mjs --check          fail if a snapshot would change (CI)
     options:
       --reports DIR   also write each report to DIR/<id>.md, and its fresh
                       snapshot to DIR/<id>.json
       --only ID       one submission

   The repository is fetched with no credentials, so a pointer to a private
   repository fails here: the site shows published code only. In GitHub
   Actions each report is appended to the job summary. A pointer is checked
   (scripts/lib/submission.mjs) before anything is fetched. */

import { readFile, writeFile, readdir, mkdir, appendFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseContentJson, LIMITS } from './lib/content-json.mjs';
import { checkSubmission } from './lib/submission.mjs';
import { ingestScheme } from './lib/scheme-ingest.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const WRITE = args.includes('--write');
const CHECK = args.includes('--check');
if (WRITE === CHECK) {
  console.error('usage: node scripts/submissions.mjs --write|--check [--reports DIR] [--only ID]');
  process.exit(2);
}
const reports = opt('--reports');
const only = opt('--only');

const names = (await readdir(join(ROOT, 'content/submissions')).catch(() => [])).filter((n) => n.endsWith('.json')).sort();
const pointers = [];
for (const name of names) {
  const s = parseContentJson(await readFile(join(ROOT, 'content/submissions', name), 'utf8'), `content/submissions/${name}`);
  const problems = checkSubmission(s);
  if (problems.length) throw new Error(`content/submissions/${name}:\n  ${problems.join('\n  ')}`);
  if (!only || s.id === only) pointers.push(s);
}
if (only && !pointers.length) throw new Error(`no submission ${only}`);
if (!pointers.length) {
  console.log('submissions: none');
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, 'No scheme submissions in content/submissions/.\n');
  process.exit(0);
}

if (reports) await mkdir(reports, { recursive: true });
const stale = [];
for (const s of pointers) {
  const path = join(ROOT, 'content/derived', `${s.id}.json`);
  const before = await readFile(path, 'utf8').catch(() => null);
  const previous = before ? parseContentJson(before, `content/derived/${s.id}.json`, { maxBytes: LIMITS.derived }) : null;
  // The drift is reported against the snapshot the site has now, when it is
  // of an earlier commit of the same repository.
  const { snapshot, report } = await ingestScheme({ repository: s.repository, commit: s.commit, previous: previous?.repository === s.repository && previous.commit !== s.commit ? previous : null });
  const text = `${JSON.stringify(snapshot, null, 2)}\n`;
  if (Buffer.byteLength(text) > LIMITS.derived) throw new Error(`${s.repository}@${s.commit}: the snapshot is larger than ${LIMITS.derived} bytes`);
  const heading = `## Submission ${s.id}: ${s.repository} at ${s.commit.slice(0, 7)}\n\n`;
  if (reports) {
    await writeFile(join(reports, `${s.id}.md`), heading + report);
    await writeFile(join(reports, `${s.id}.json`), text);
  }
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${heading}${report}\n`);
  if (WRITE) {
    await writeFile(path, text);
    console.log(`submissions: wrote content/derived/${s.id}.json (${s.repository} at ${s.commit.slice(0, 7)})`);
  } else if (before !== text) stale.push(s.id);
  else console.log(`submissions: ${s.id} is current`);
}
if (stale.length) {
  console.error(`submissions: the snapshot of ${stale.join(', ')} is not what the repository says at its commit; run node scripts/submissions.mjs --write`);
  process.exit(1);
}
