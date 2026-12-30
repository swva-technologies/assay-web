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
     concepts/<id>.html     each concept page content/concepts/<id>.json
     concepts/index.html    the list of concepts
     schemes/<id>.html      also from a map content/maps/<id>.json, checked
                            against its evidence (scripts/lib/map.mjs) and
                            drawn by scripts/lib/map-render.mjs
     404.html               content/pages/404.html with links from the site
                            root, so it works at any depth
     sitemap.xml, robots.txt  from the pages and content/site.json
     <language>/…           the pages content/i18n/languages.json lists for a
                            language, from its catalogues (docs/TRANSLATIONS.md)
     js/ modules            import specifiers stamped with versions
                            (scripts/lib/assets.mjs)

   Nothing is fetched and nothing is installed: Node's standard library only. */

import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkManifest, checkClaim, checkConcept, TITLE_SUFFIX } from './lib/schema.mjs';
import { page, pageUrl, stampClaims, schemePage, schemesIndex, schemeCards, figureHtml, conceptPage, conceptsIndex, conceptCards, iconHtml, inLanguage } from './lib/render.mjs';
import { checkFigure } from './lib/figure.mjs';
import { joinMap } from './lib/map.mjs';
import { checkSubmission, submissionProblems, checkSchemeSnapshot } from './lib/submission.mjs';
import { mapPage, mapCounts } from './lib/map-render.mjs';
import { assetVersions, fileVersion } from './lib/assets.mjs';
import { escapeHtml, plainText } from './lib/markup.mjs';
import { parseContentJson, LIMITS } from './lib/content-json.mjs';
import { t, withLanguage, listOf, translateHtml, translateContent, readCatalogue, checkLanguages, scriptTexts, scriptCatalogue } from './lib/i18n.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');

/* Content is untrusted data: every JSON file is read through the strict
   reader (size limit, no duplicate keys, no control, bidirectional or
   invisible character anywhere). */
async function readJson(path) {
  const limit = path.startsWith('content/derived/') ? LIMITS.derived : LIMITS.content;
  return parseContentJson(await readFile(join(ROOT, path), 'utf8'), path, { maxBytes: limit });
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

/** A page served at any depth (the 404 page) cannot use relative links:
    prefix each one with the site's absolute path. */
function fromSiteRoot(html, base) {
  return html.replace(/(\shref=")(?![a-z][a-z0-9+.-]*:|\/|#)/gi, `$1${base}`);
}

/** A page's title and description for search results: its `search` field, or
    its name and summary. */
function searchText(x, name, what) {
  const text = (t) => plainText(t).replace(/\s+/g, ' ').trim();
  return {
    title: `${x.search?.title ? t(x.search.title) : [text(t(name)), what && t(what)].filter(Boolean).join(t(', '))}${TITLE_SUFFIX}`,
    description: t(x.search?.description) ?? text(t(x.summary)),
  };
}

/** Every page this build produces, as [path, html]. */
export async function buildSite() {
  return (await build()).pages;
}

/** What the translations lack, { dir: Map(page → [English text]) }, and the
    entries no page uses, { dir: [English text] }. */
export async function missingTranslations() {
  const { missing, unused } = await build();
  return { missing, unused };
}

/** Everything the build writes, as [path, text]: the pages, the sitemap and
    robots.txt, and the version-stamped modules. */
export async function buildOutputs() {
  const { pages, files } = await build();
  return [...pages, ...files];
}

async function build() {
  const site = await readJson('content/site.json');
  if (!/^https:\/\/[^/]+\/(.+\/)?$/.test(site.url)) throw new Error('content/site.json: url must be https and end with /');
  const base = new URL(site.url).pathname;
  // Translations first: the build writes the modules that hold the words the
  // interactive figures say (js/lib/say.js), and stamps them with the rest.
  const { languages } = await readJson('content/i18n/languages.json');
  const wrong = [];
  const spoken = [];
  for (const f of (await readdir(join(ROOT, 'js/figures'))).sort()) spoken.push(...scriptTexts(await readFile(join(ROOT, 'js/figures', f), 'utf8'), `js/figures/${f}`));
  const catalogues = new Map();
  const missing = {};
  const written = {};
  for (const language of languages) {
    const dir = `content/i18n/${language.dir}`;
    const files = [];
    for (const name of (await readdir(join(ROOT, dir)).catch(() => [])).filter((n) => n.endsWith('.json')).sort()) files.push([`${dir}/${name}`, await readJson(`${dir}/${name}`)]);
    const catalogue = readCatalogue(language, files, wrong);
    catalogues.set(language.dir, catalogue);
    missing[language.dir] = new Map();
    const lacks = new Set();
    const module = `js/i18n/${language.dir}.js`;
    written[module] = scriptCatalogue(language, catalogue, spoken, lacks);
    if (lacks.size) missing[language.dir].set(module, [...lacks]);
  }
  const assets = await assetVersions(ROOT, written);
  const versions = { ...assets.versions };
  for (const f of ['favicon.svg', 'favicon.png', 'apple-touch-icon.png', 'images/logo-light.png', 'images/logo-dark.png']) versions[f] = await fileVersion(ROOT, f);
  const library = await readJson('content/assay.json');
  const errors = [];
  for (const [id, claim] of Object.entries(library.claims)) checkClaim(claim, `content/assay.json claims.${id}`, null, errors);

  const concepts = [];
  for (const name of (await readdir(join(ROOT, 'content/concepts'))).filter((n) => n.endsWith('.json')).sort()) {
    const c = await readJson(`content/concepts/${name}`);
    const problems = checkConcept(c, library);
    if (c.id !== name.replace(/\.json$/, '')) problems.push(`id ${c.id} does not match the file name`);
    errors.push(...problems.map((p) => `content/concepts/${name}: ${p}`));
    concepts.push(c);
  }
  concepts.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  const conceptMap = new Map(concepts.map((c) => [c.id, c]));

  const manifests = [];
  for (const name of (await readdir(join(ROOT, 'content/schemes')).catch((e) => (e.code === 'ENOENT' ? [] : Promise.reject(e)))).filter((n) => n.endsWith('.json')).sort()) {
    const m = await readJson(`content/schemes/${name}`);
    const problems = checkManifest(m, library, [...conceptMap.keys()]);
    if (m.id !== name.replace(/\.json$/, '')) problems.push(`id ${m.id} does not match the file name`);
    errors.push(...problems.map((p) => `content/schemes/${name}: ${p}`));
    manifests.push(m);
  }
  manifests.sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));

  // Maps (assay-web/map@1) are checked and joined with their evidence. A
  // scheme map is that scheme's page, in place of a manifest.
  const maps = [];
  const mapNames = await readdir(join(ROOT, 'content/maps')).catch((e) => (e.code === 'ENOENT' ? [] : Promise.reject(e)));
  // Derived snapshots (scripts/ingest.mjs), by id; a map names its own.
  const derived = new Map();
  for (const name of (await readdir(join(ROOT, 'content/derived')).catch(() => [])).filter((n) => n.endsWith('.json')).sort()) {
    derived.set(name.replace(/\.json$/, ''), { ...await readJson(`content/derived/${name}`), id: name.replace(/\.json$/, '') });
  }
  // Submissions (plan §7): a pointer per submitted scheme map, naming the
  // public repository and commit its snapshot is read from.
  const overlays = [];
  for (const name of mapNames.filter((n) => n.endsWith('.json')).sort()) overlays.push([name, await readJson(`content/maps/${name}`)]);
  const submissions = new Map();
  for (const name of (await readdir(join(ROOT, 'content/submissions')).catch(() => [])).sort()) {
    const at = `content/submissions/${name}`;
    if (!name.endsWith('.json')) { errors.push(`${at}: only .json pointers belong here`); continue; }
    const s = await readJson(at);
    const problems = checkSubmission(s);
    if (!problems.length) {
      if (s.id !== name.replace(/\.json$/, '')) problems.push(`id ${s.id} does not match the file name`);
      problems.push(...submissionProblems(s, { maps: overlays.map(([, m]) => m), snapshots: [...derived.keys()] }));
      const snap = derived.get(s.id);
      if (snap) problems.push(...checkSchemeSnapshot(snap).map((p) => `content/derived/${s.id}.json: ${p}`));
    }
    errors.push(...problems.map((p) => `${at}: ${p}`));
    if (!problems.length) submissions.set(s.id, s);
  }
  for (const [name, m] of overlays) {
    if (m?.subject === 'scheme' && m.derived !== undefined && !submissions.has(m.id)) {
      errors.push(`content/maps/${name}: a scheme map joins a snapshot only through its submission (content/submissions/${m.id}.json)`);
      continue;
    }
    const { errors: problems, model } = joinMap(m, { library, concepts: [...conceptMap.keys()], derived: m.derived ? derived.get(m.derived) ?? null : null, submission: submissions.get(m.id) ?? null });
    if (m.id !== name.replace(/\.json$/, '')) problems.push(`id ${m.id} does not match the file name`);
    errors.push(...problems.map((p) => `content/maps/${name}: ${p}`));
    if (model) maps.push(model);
    if (manifests.some((x) => x.id === m.id)) errors.push(`content/maps/${name}: scheme ${m.id} has both a manifest and a map; a map replaces the manifest`);
  }
  // What the schemes list, the home page and the concept pages read of a
  // scheme, whether it is a manifest or a map.
  const schemes = [
    ...manifests,
    ...maps.filter((x) => x.subject === 'scheme').map((x) => ({
      id: x.id, order: x.order, name: x.title, family: x.family, summary: x.summary,
      standardisation: x.standardisation, contentStatus: x.contentStatus, blocks: x.blocks, map: x, counts: mapCounts(x),
    })),
  ].sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
  if (errors.length) throw new Error(`content does not pass its checks:\n  ${errors.join('\n  ')}`);

  // Everything is read before rendering, which is synchronous and runs once
  // for each language.
  const handPages = [];
  const figures = new Map();
  for (const name of (await readdir(join(ROOT, 'content/pages'))).filter((n) => n.endsWith('.html')).sort()) {
    const fm = frontMatter(await readFile(join(ROOT, 'content/pages', name), 'utf8'), name);
    handPages.push([name, fm]);
    for (const [, figName] of fm.body.matchAll(/<!-- figure(?:-source)?:([a-z][\w-]*(?:\/[a-z][\w-]*)?)/g)) {
      if (!figures.has(figName)) figures.set(figName, await readJson(`content/figures/${figName}.json`));
    }
  }

  const shell = { library, site, versions, languages };

  /* The pages of the language being rendered that `wants` accepts, as
     [path within the language, html]. */
  const render = (wants) => {
    const out = [];
    const add = (path, contents) => { if (wants(path)) out.push([path, page(contents())]); };
    for (const [name, fm] of handPages) {
      if (!wants(name)) continue;
      let body = stampClaims(translateHtml(fm.body), library)
        .replace('<!-- schemes:cards -->', schemeCards(schemes, 'schemes/'))
        .replace('<!-- concepts:cards -->', conceptCards(concepts, 'concepts/'));
      // <!-- icon:NAME --> draws an icon of the site's set.
      body = body.replace(/<!-- icon:([a-z][a-z-]*) -->/g, (_, icon) => iconHtml(icon));
      // <!-- figure:NAME caption --> draws content/figures/NAME.json, and
      // <!-- figure-source:NAME --> shows that JSON (the figure gallery).
      for (const [mark, figName] of [...body.matchAll(/<!-- figure-source:([a-z][\w-]*(?:\/[a-z][\w-]*)?) -->/g)]) {
        const json = JSON.stringify(figures.get(figName), null, 2);
        body = body.replace(mark, `<details class="figure-source"><summary>The JSON for this figure</summary><pre><code>${escapeHtml(json)}</code></pre></details>`);
      }
      for (const [mark, figName, caption] of [...body.matchAll(/<!-- figure:([a-z][\w-]*(?:\/[a-z][\w-]*)?) ([^]*?) -->/g)]) {
        const spec = translateContent(figures.get(figName));
        const problems = checkFigure(spec, `content/figures/${figName}.json`);
        if (problems.length) throw new Error(problems.join('\n'));
        body = body.replace(mark, figureHtml(spec, `figure-${figName.replace('/', '-')}`, caption));
      }
      const anywhere = name === '404.html';
      out.push([name, page({
        root: anywhere ? base : '', path: name, title: t(fm.title), description: t(fm.description), current: fm.nav,
        body: anywhere ? fromSiteRoot(body, base) : body, ...shell, noindex: anywhere,
      })]);
    }
    for (const m of manifests) {
      add(`schemes/${m.id}.html`, () => ({
        root: '../',
        path: `schemes/${m.id}.html`,
        ...searchText(m, m.name, 'post-quantum signature scheme, explained'),
        current: 'schemes',
        body: schemePage(m, library, conceptMap),
        ...shell,
      }));
    }
    for (const x of maps.filter((y) => y.subject === 'scheme')) {
      add(`schemes/${x.id}.html`, () => ({
        root: '../',
        path: `schemes/${x.id}.html`,
        ...searchText(x, x.title, 'post-quantum signature scheme, explained'),
        current: 'schemes',
        body: mapPage(x, library, conceptMap),
        ...shell,
      }));
    }
    // The map of Assay itself is the how-it-works page.
    const assayMap = maps.find((y) => y.subject === 'assay');
    if (assayMap) {
      add('how-it-works.html', () => ({
        root: '',
        path: 'how-it-works.html',
        ...searchText(assayMap, assayMap.title),
        current: 'how',
        body: mapPage(assayMap, library, conceptMap, ''),
        ...shell,
      }));
    }
    if (maps.filter((y) => y.subject === 'assay').length > 1) throw new Error('content/maps: one map of Assay at most');
    add('schemes/index.html', () => ({
      root: '../',
      path: 'schemes/index.html',
      title: `${t('Post-quantum signature schemes, compared and explained')}${TITLE_SUFFIX}`,
      description: t('{names}: post-quantum signature schemes compared, each with its cryptography explained in pictures, block by block.', { names: listOf(schemes.map((x) => x.name)) }),
      current: 'schemes',
      body: schemesIndex(schemes),
      ...shell,
    }));
    for (const c of concepts) {
      add(`concepts/${c.id}.html`, () => ({
        root: '../',
        path: `concepts/${c.id}.html`,
        ...searchText(c, c.title, 'explained in pictures'),
        current: 'concepts',
        body: conceptPage(c, library, schemes),
        ...shell,
      }));
    }
    add('concepts/index.html', () => ({
      root: '../',
      path: 'concepts/index.html',
      title: `${t('The ideas behind post-quantum cryptography, in pictures')}${TITLE_SUFFIX}`,
      description: t('Merkle trees, Fiat–Shamir, syndrome decoding and more: the cryptography that post-quantum signature schemes share, explained in pictures.'),
      current: 'concepts',
      body: conceptsIndex(concepts, schemes),
      ...shell,
    }));
    return out;
  };

  const out = render(() => true);
  errors.push(...checkLanguages(languages, out.map(([p]) => p)).map((p) => `content/i18n/languages.json: ${p}`));
  errors.push(...wrong);
  const unused = {};
  for (const language of languages) {
    const catalogue = catalogues.get(language.dir);
    for (const path of errors.length ? [] : language.pages) {
      const lacks = new Set();
      try {
        for (const [p, html] of withLanguage(language, catalogue, lacks, () => render((q) => q === path))) out.push([inLanguage(language, p), html]);
      } catch (e) { errors.push(`${inLanguage(language, path)}: ${e.message}`); }
      if (lacks.size) missing[language.dir].set(path, [...lacks]);
    }
    unused[language.dir] = [...catalogue.strings.keys()].filter((x) => !catalogue.used.has(x));
  }
  if (errors.length) throw new Error(`translations do not pass their checks:\n  ${errors.join('\n  ')}`);
  out.sort(([a], [b]) => a.localeCompare(b));

  const listed = out.map(([p]) => p).filter((p) => p !== '404.html');
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${listed.map((p) => pageUrl(site, p)).sort().map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}
</urlset>
`;
  const robots = `User-agent: *
Allow: /
Sitemap: ${new URL('sitemap.xml', site.url).href}
`;
  return { pages: out, missing, unused, files: [['sitemap.xml', sitemap], ['robots.txt', robots], ...assets.files] };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  try {
    const pages = await buildOutputs();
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
      console.error(`These files are out of date; run node scripts/build.mjs and commit:\n  ${stale.join('\n  ')}`);
      process.exit(1);
    }
    if (CHECK) console.log(`${pages.length} files up to date`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
