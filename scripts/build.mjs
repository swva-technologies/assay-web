#!/usr/bin/env node
/* The build: content/ → static HTML. Run after any change under content/ or
   scripts/lib/, and commit the output with the change.

     node scripts/build.mjs           write the pages
     node scripts/build.mjs --check   fail if the committed pages differ (CI)

   It writes:
     <name>.html            each content/pages/<name>.html in the page shell,
                            with its <li data-claim="id"></li> items filled
                            from content/assay.json
     schemes/<id>.html      each scheme manifest content/schemes/<id>.json
     schemes/index.html     the list of schemes

   Nothing is fetched and nothing is installed: Node's standard library only. */

import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkManifest, checkClaim } from './lib/schema.mjs';
import { page, stampClaims, schemePage, schemesIndex, schemeCards, figureHtml } from './lib/render.mjs';
import { checkFigure } from './lib/figure.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');

async function readJson(path) {
  return JSON.parse(await readFile(join(ROOT, path), 'utf8'));
}

function frontMatter(source, path) {
  const field = (name) => {
    const m = new RegExp(`<!--\\s*${name}:\\s*([^]*?)\\s*-->`).exec(source);
    if (!m) throw new Error(`${path}: missing <!-- ${name}: … -->`);
    return m[1];
  };
  return {
    title: field('title'),
    description: field('description'),
    nav: field('nav'),
    body: source.replace(/^(\s*<!--[^]*?-->\s*\n)+/, ''),
  };
}

/** Every page this build produces, as [path, html]. */
export async function buildSite() {
  const library = await readJson('content/assay.json');
  const errors = [];
  for (const [id, claim] of Object.entries(library.claims)) checkClaim(claim, `content/assay.json claims.${id}`, null, errors);

  const manifests = [];
  for (const name of (await readdir(join(ROOT, 'content/schemes'))).filter((n) => n.endsWith('.json')).sort()) {
    const m = await readJson(`content/schemes/${name}`);
    const problems = checkManifest(m, library);
    if (m.id !== name.replace(/\.json$/, '')) problems.push(`id ${m.id} does not match the file name`);
    errors.push(...problems.map((p) => `content/schemes/${name}: ${p}`));
    manifests.push(m);
  }
  manifests.sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
  if (errors.length) throw new Error(`content does not pass its checks:\n  ${errors.join('\n  ')}`);

  const out = [];
  for (const name of (await readdir(join(ROOT, 'content/pages'))).filter((n) => n.endsWith('.html')).sort()) {
    const fm = frontMatter(await readFile(join(ROOT, 'content/pages', name), 'utf8'), name);
    let body = stampClaims(fm.body, library).replace('<!-- schemes:cards -->', schemeCards(manifests, 'schemes/'));
    // <!-- figure:NAME caption --> draws content/figures/NAME.json.
    for (const [mark, figName, caption] of [...body.matchAll(/<!-- figure:([a-z][\w-]*) ([^]*?) -->/g)]) {
      const spec = await readJson(`content/figures/${figName}.json`);
      const problems = checkFigure(spec, `content/figures/${figName}.json`);
      if (problems.length) throw new Error(problems.join('\n'));
      body = body.replace(mark, figureHtml(spec, `figure-${figName}`, caption));
    }
    out.push([name, page({ root: '', title: fm.title, description: fm.description, current: fm.nav, body, library })]);
  }
  for (const m of manifests) {
    out.push([`schemes/${m.id}.html`, page({
      root: '../',
      title: `${m.name}, explained — Assay`,
      description: m.summary.replace(/[`*$[\]]/g, '').replace(/\(https?:[^)]*\)/g, ''),
      current: 'schemes',
      body: schemePage(m, library),
      library,
    })]);
  }
  out.push(['schemes/index.html', page({
    root: '../',
    title: 'Schemes — Assay, explained',
    description: 'The signature schemes explained on this site, each drawn whole and block by block.',
    current: 'schemes',
    body: schemesIndex(manifests),
    library,
  })]);
  return out;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  try {
    const pages = await buildSite();
    const stale = [];
    for (const [path, html] of pages) {
      const target = join(ROOT, path);
      let current = null;
      try { current = await readFile(target, 'utf8'); } catch { /* new page */ }
      if (current === html) continue;
      if (CHECK) stale.push(path);
      else {
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, html);
        console.log(`wrote ${path}`);
      }
    }
    if (stale.length) {
      console.error(`These pages are out of date; run node scripts/build.mjs and commit:\n  ${stale.join('\n  ')}`);
      process.exit(1);
    }
    if (CHECK) console.log(`${pages.length} pages up to date`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
