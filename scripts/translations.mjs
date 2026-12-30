#!/usr/bin/env node
/* What the translations still lack (docs/TRANSLATIONS.md). A text with no
   translation is shown in English on the page that needs it, so this never
   fails a build; a translation that breaks its rules does, in build.mjs.

     node scripts/translations.mjs                  a count for each language and page, and the unused entries
     node scripts/translations.mjs --missing es     what Spanish lacks, as a catalogue to fill in
     node scripts/translations.mjs --missing es concepts/hash-chains.html   for one page */

import { missingTranslations } from './build.mjs';

const at = process.argv.indexOf('--missing');
const { missing, unused } = await missingTranslations();
if (at > 0) {
  const [dir, page] = process.argv.slice(at + 1);
  if (!missing[dir]) { console.error(`no language ${dir}; one of ${Object.keys(missing).join(', ')}`); process.exit(2); }
  const texts = new Set([...missing[dir]].filter(([p]) => !page || p === page).flatMap(([, list]) => list));
  console.log(JSON.stringify(Object.fromEntries([...texts].map((x) => [x, ''])), null, 2));
} else {
  for (const [dir, pages] of Object.entries(missing)) {
    console.log(`${dir}: ${pages.size ? `${pages.size} pages show some English` : 'complete'}${unused[dir].length ? `; ${unused[dir].length} unused entries` : ''}`);
    for (const [page, list] of pages) console.log(`  ${page}: ${list.length} texts`);
    for (const x of unused[dir]) console.log(`  unused: ${x.length > 90 ? `${x.slice(0, 90)}…` : x}`);
  }
}
