#!/usr/bin/env node
/* The pin report: what would change if the site moved its Assay pin to
   Assay's main. For every cited declaration, at the pin and at main: does it
   still exist in its module, did its statement change, and does Assay's API
   table still give it the status the chip shows, in the same words.

     node scripts/pin-report.mjs            Markdown on stdout
     node scripts/pin-report.mjs --out f    also write it to f

   A report, never a change: the scheduled workflow (pin-report.yml) files it
   as an issue, and a person moves the pin (docs/DEVELOPMENT.md, "Move the
   Assay pin"). Exit status 0 whatever it finds; 2 when it cannot run. */

import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkout, branchHead } from './lib/git.mjs';
import { declarationLine, declarationStatement } from './lib/lean.mjs';
import { parseApiSurface, crossCheck } from './lib/api-surface.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const outIndex = process.argv.indexOf('--out');
const library = JSON.parse(await readFile(join(ROOT, 'content/assay.json'), 'utf8'));
const { repository, commit: pin, statusSource } = library.assay;

// Every claim cited from Assay: the library's, and inline ones in manifests.
const claims = Object.entries(library.claims).map(([id, c]) => [`\`${id}\``, c]);
for (const name of (await readdir(join(ROOT, 'content/schemes')).catch((e) => (e.code === 'ENOENT' ? [] : Promise.reject(e)))).filter((n) => n.endsWith('.json')).sort()) {
  const m = JSON.parse(await readFile(join(ROOT, 'content/schemes', name), 'utf8'));
  for (const b of m.blocks) {
    (b.claims ?? []).forEach((c, i) => {
      if (typeof c === 'object' && c.source === 'assay') claims.push([`\`${m.id}\` block \`${b.id}\` claim ${i + 1}`, c]);
    });
  }
}

async function read(dir, path) {
  try { return await readFile(join(dir, path), 'utf8'); } catch { return null; }
}

const short = (c) => c.slice(0, 7);
let report;
try {
  const main = branchHead(repository, 'main');
  if (main === pin) {
    report = `# Assay pin report\n\nThe site pins \`${repository}\` at \`${short(pin)}\`, which is Assay's \`main\`. Nothing to review.\n`;
  } else {
    const [at, now] = [await checkout(repository, pin), await checkout(repository, main)];
    try {
      const table = parseApiSurface(await read(now.dir, statusSource) ?? '');
      const sections = { gone: [], status: [], wording: [], statement: [], same: 0 };
      for (const [label, c] of claims) {
        const [before, after] = [await read(at.dir, c.module), await read(now.dir, c.module)];
        const where = `${label} (\`${c.module}\`)`;
        if (after === null) { sections.gone.push(`- ${where}: the module no longer exists at main`); continue; }
        let changed = false;
        for (const d of c.declarations) {
          if (!declarationLine(after, d)) { sections.gone.push(`- ${where}: \`${d}\` is not declared there at main (renamed or moved?)`); changed = true; continue; }
          const [s0, s1] = [declarationStatement(before ?? '', d), declarationStatement(after, d)];
          if (s0 !== s1) { sections.statement.push(`- ${where}: \`${d}\`\n  - pin: \`${s0}\`\n  - main: \`${s1}\``); changed = true; }
        }
        const { problems, surface } = crossCheck(c, table);
        if (problems.length) { sections.status.push(...problems.map((p) => `- ${where}: ${p}`)); changed = true; }
        else if (JSON.stringify(surface) !== JSON.stringify(c.surface ?? {})) {
          sections.wording.push(...Object.keys(surface).filter((d) => surface[d] !== c.surface?.[d]).map((d) => `- ${where}: \`${d}\`: "${c.surface?.[d] ?? ''}" → "${surface[d]}"`));
          changed = true;
        }
        if (!changed) sections.same += 1;
      }
      const block = (title, items, note) => (items.length ? `## ${title} (${items.length})\n\n${note}\n\n${items.join('\n')}\n\n` : '');
      report = `# Assay pin report

The site pins \`${repository}\` at \`${short(pin)}\`; Assay's \`main\` is at \`${short(main)}\`
([compare](https://github.com/${repository}/compare/${pin}...${main})). ${claims.length} cited claims were checked against \`main\`; ${sections.same} would move unchanged.

${block('Gone or moved', sections.gone, 'Grounding would fail: find where the declaration went, or rewrite the citation.')}${block('Status no longer matches', sections.status, "The cross-check against Assay's API table would fail: the chip or the claim must change.")}${block('Status worded differently', sections.wording, "Same status, new words in Assay's table: re-read the claim's statement against them.")}${block('Statement changed', sections.statement, 'Re-read the claim against the new statement (compared up to `:=`; a change in a proof alone is not listed).')}To move the pin, follow "Move the Assay pin" in \`docs/DEVELOPMENT.md\`.
`;
    } finally {
      await at.cleanup();
      await now.cleanup();
    }
  }
} catch (error) {
  console.error(`pin report: ${error.message}`);
  process.exit(2);
}
process.stdout.write(report);
if (outIndex > 0) await writeFile(process.argv[outIndex + 1], report);
