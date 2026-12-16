#!/usr/bin/env node
/* A first map of a scheme from its reference repository (plan §7), for its
   author to finish and submit.

     node scripts/draft-map.mjs OWNER/REPO COMMIT --id ID --contact @handle \
       --title TITLE --spec-title T --spec-version V --spec-date YYYY-MM-DD --spec-url https://…

   Writes, with the same id:
     content/submissions/ID.json   the pointer
     content/derived/ID.json       the snapshot of the repository at COMMIT
     content/maps/ID.json          the draft overlay
   and prints the notes: what to write, and the goals the repository's API
   table suggests for each block. Options:
     --notes FILE   write the notes to FILE instead
     --force        replace files that exist
     --offline      ask GitHub for nothing (no gate results)
     --dir PATH     read a local copy at COMMIT instead of fetching OWNER/REPO
     --root DIR     write under DIR instead of this repository */

import { writeFile, mkdir, access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ingestScheme } from './lib/scheme-ingest.mjs';
import { draftMap } from './lib/draft-map.mjs';
import { checkSubmission } from './lib/submission.mjs';
import { checkMap } from './lib/map.mjs';

const args = process.argv.slice(2);
const VALUED = ['--id', '--contact', '--title', '--spec-title', '--spec-version', '--spec-date', '--spec-url', '--notes', '--dir', '--root'];
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const positional = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && VALUED.includes(args[i - 1])));
const [repository, commit] = positional;
const usage = 'usage: node scripts/draft-map.mjs OWNER/REPO COMMIT --id ID --contact @handle --title TITLE --spec-title T --spec-version V --spec-date YYYY-MM-DD --spec-url URL [--notes FILE] [--force] [--offline] [--dir PATH] [--root DIR]';

const submission0 = { schema: 'assay-web/submission@1', id: opt('--id'), repository, commit, contact: opt('--contact') };
const problems = checkSubmission(submission0);
if (problems.length) {
  console.error(`${usage}\n  ${problems.join('\n  ')}`);
  process.exit(2);
}
const ROOT = opt('--root') ?? join(dirname(fileURLToPath(import.meta.url)), '..');
const { id, contact } = submission0;
const paths = { submission: `content/submissions/${id}.json`, derived: `content/derived/${id}.json`, map: `content/maps/${id}.json` };
if (!args.includes('--force')) {
  for (const p of Object.values(paths)) {
    if (await access(join(ROOT, p)).then(() => true, () => false)) { console.error(`${p} exists; pass --force to replace it`); process.exit(1); }
  }
}

const { snapshot, report } = await ingestScheme({ repository, commit, dir: opt('--dir') ?? null, offline: args.includes('--offline') });
const { map, submission, notes } = draftMap(snapshot, {
  id, contact, title: opt('--title'),
  specification: { title: opt('--spec-title'), version: opt('--spec-version'), date: opt('--spec-date'), url: opt('--spec-url') },
});
// The draft's only problems should be the texts left to write.
const left = checkMap(map).filter((e) => !e.includes('still says'));
if (left.length) { console.error(`the draft does not pass its checks:\n  ${left.join('\n  ')}`); process.exit(1); }

for (const [key, value] of [['submission', submission], ['derived', snapshot], ['map', map]]) {
  await mkdir(dirname(join(ROOT, paths[key])), { recursive: true });
  await writeFile(join(ROOT, paths[key]), `${JSON.stringify(value, null, 2)}\n`);
  console.error(`draft-map: wrote ${paths[key]}`);
}
const text = `${notes}\n---\n\n${report}`;
if (opt('--notes')) await writeFile(opt('--notes'), text);
else process.stdout.write(text);
