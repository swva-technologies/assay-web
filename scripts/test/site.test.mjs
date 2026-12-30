/* The built site, page by page: what every page must carry, what none may
   carry, and that the committed pages are what the build makes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite, buildOutputs } from '../build.mjs';
import { assetVersions, importsOf } from '../lib/assets.mjs';
import { CSP } from '../lib/render.mjs';
import { textLength } from '../lib/figures/common.mjs';
import { STATUSES, TITLE_SUFFIX, SEARCH_BUDGETS, checkSearch } from '../lib/schema.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const pages = await buildSite();
const outputs = await buildOutputs();
const site = JSON.parse(await readFile(join(ROOT, 'content/site.json'), 'utf8'));
const BASE = new URL(site.url).pathname;
// Addresses a page gives of itself, in every language; the browser fetches none of them.
const OWN_ADDRESSES = /<link rel="(?:canonical|alternate)"[^>]*>/g;
const { languages } = JSON.parse(await readFile(join(ROOT, 'content/i18n/languages.json'), 'utf8'));
/** A page's language (null: English) and its path within that language. */
const inLanguage = (path) => {
  const l = languages.find((x) => path.startsWith(`${x.dir}/`));
  return l ? [l, path.slice(l.dir.length + 1)] : [null, path];
};
const catalogues = new Map(await Promise.all(languages.map(async (l) => {
  const dir = join(ROOT, 'content/i18n', l.dir);
  return [l.dir, Object.assign({}, ...await Promise.all((await readdir(dir)).map(async (f) => JSON.parse(await readFile(join(dir, f), 'utf8')))))];
})));
const library = JSON.parse(await readFile(join(ROOT, 'content/assay.json'), 'utf8'));
const manifests = await Promise.all((await readdir(join(ROOT, 'content/schemes')).catch(() => [])).filter((n) => n.endsWith('.json'))
  .map(async (n) => JSON.parse(await readFile(join(ROOT, 'content/schemes', n), 'utf8'))));

const submissions = await Promise.all((await readdir(join(ROOT, 'content/submissions')).catch(() => [])).filter((n) => n.endsWith('.json'))
  .map(async (n) => JSON.parse(await readFile(join(ROOT, 'content/submissions', n), 'utf8'))));

const maps = await Promise.all((await readdir(join(ROOT, 'content/maps')).catch(() => [])).filter((n) => n.endsWith('.json'))
  .map(async (n) => JSON.parse(await readFile(join(ROOT, 'content/maps', n), 'utf8'))));

/* Repositories a page may link to on GitHub: Assay, this site, the sources
   manifests and maps declare (which scripts/ground.mjs clones anonymously,
   so they are public), and the
   submitted reference repositories (which scripts/submissions.mjs fetches
   with no credentials, so they are public too). */
const SUBMITTED = submissions.map((s) => s.repository);
const DECLARED = [...manifests, ...maps].flatMap((m) => Object.values(m.sources ?? {}).map((s) => s.repository));
const PUBLIC_REPOS = new Set(['swva-technologies/assay', 'swva-technologies/assay-web', ...DECLARED, ...SUBMITTED]);

test('the committed files are exactly what the build makes', async () => {
  for (const [path, text] of outputs) {
    assert.equal(await readFile(join(ROOT, path), 'utf8'), text, `${path} is stale: run node scripts/build.mjs`);
  }
});

for (const [path, html] of pages) {
  test(`${path}: security policy and markup hygiene`, () => {
    const head = html.slice(0, html.indexOf('</head>'));
    assert.ok(head.indexOf('http-equiv="Content-Security-Policy"') < head.indexOf('<script'), 'the CSP comes before any script');
    assert.ok(html.includes(`content="${CSP}"`), 'the exact policy');
    assert.match(head, /<meta name="referrer" content="strict-origin-when-cross-origin">/);
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/i, 'no inline script');
    assert.doesNotMatch(html, /<style[\s>]/, 'no style element');
    assert.doesNotMatch(html, /\sstyle=/, 'no style attribute');
    assert.doesNotMatch(html, /\son[a-z]+=/i, 'no event-handler attribute');
    assert.doesNotMatch(html, /<(iframe|object|embed|form|base)\b/i);
    for (const [, src] of html.replace(OWN_ADDRESSES, '').matchAll(/<(?:script|link|img)[^>]+(?:src|href)="([^"]+)"/g)) {
      assert.doesNotMatch(src, /^(https?:)?\/\//, `${src}: every subresource is same-origin`);
    }
  });

  test(`${path}: ids are unique and links resolve`, async () => {
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, `duplicate id in ${path}`);
    for (const [, href, rest] of html.matchAll(/<a\s+href="([^"]+)"([^>]*)>/g)) {
      if (href.startsWith('https://')) {
        assert.match(rest, /rel="noopener noreferrer"/, `${href} needs rel`);
        const gh = /^https:\/\/github\.com\/([^/]+\/[^/#?]+)/.exec(href);
        if (gh) assert.ok(PUBLIC_REPOS.has(gh[1]), `${href}: GitHub links go only to public, declared repositories`);
        continue;
      }
      assert.doesNotMatch(href, /^[a-z]+:/i, `${href}: only https leaves the site`);
      const [file, anchor] = href.split('#');
      // The 404 page is served at any depth, so its links start at the site root.
      if (path === '404.html' && file) assert.ok(file.startsWith(BASE), `404.html: ${href} must start at ${BASE}`);
      else assert.ok(!file.startsWith('/'), `${path}: ${href} must be relative, so the site works under any path`);
      const target = !file ? path : file.startsWith('/') ? file.slice(BASE.length) : normalize(join(dirname(path), file));
      const built = pages.find(([p]) => p === target);
      assert.ok(built || (await stat(join(ROOT, target)).catch(() => null)), `${path}: ${href} names no page`);
      if (anchor) assert.match(built[1], new RegExp(`\\sid="${anchor}"`), `${path}: ${href} names no anchor`);
    }
  });

  test(`${path}: names no private repository`, () => {
    // Scheme models kept in private repositories (assay-<scheme>) are never
    // named, linked or described here; assay-web and the shared assay-gates
    // workflow are the public exceptions, and so are a submitted repository
    // (public, by the ingest) and a source a map or manifest declares (public,
    // by the grounding), wherever its full name owner/name appears. The
    // site's own address is no repository.
    const rest = [...SUBMITTED, ...DECLARED].reduce((h, r) => h.split(r).join(''), html.split(site.url).join(''));
    assert.doesNotMatch(rest, /\bassay-(?!web\b|gates\b)[a-z0-9]/i);
  });

  test(`${path}: every cited claim shows its recorded status`, () => {
    for (const [, key, status, label] of html.matchAll(/<li data-claim="([^"]+)"><span class="status status-(\w+)">([^<]+)<\/span>/g)) {
      const [language] = inLanguage(path);
      assert.equal(label, language ? catalogues.get(language.dir)[STATUSES[status]] : STATUSES[status], key);
      if (key.startsWith('assay:') || !key.includes(':')) {
        const id = key.replace(/^assay:/, '');
        assert.equal(library.claims[id].status, status, `${key} status`);
      }
    }
    assert.doesNotMatch(html, /<li data-claim="[^"]+"><\/li>/, 'no unfilled claim');
  });
}

test('runtime scripts have no HTML sink and no eval', async () => {
  const files = [];
  const walk = async (dir) => {
    for (const e of await readdir(join(ROOT, dir), { withFileTypes: true })) {
      if (e.isDirectory()) await walk(join(dir, e.name));
      else if (e.name.endsWith('.js')) files.push(join(dir, e.name));
    }
  };
  await walk('js');
  assert.ok(files.length >= 5);
  for (const f of files) {
    const code = (await readFile(join(ROOT, f), 'utf8')).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\.(innerHTML|outerHTML)\s*[+]?=[^=]|insertAdjacentHTML|document\.write|DOMParser|createContextualFragment|\beval\s*\(|new Function\s*\(|set(Timeout|Interval)\s*\(\s*["'`]/, f);
    assert.doesNotMatch(code, /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource/, `${f}: the pages fetch nothing (connect-src 'none')`);
  }
});

test('the example map’s challenge-space column is recomputed, not typed', () => {
  const example = JSON.parse(readFileSync(join(ROOT, 'scripts/test/fixtures/example-map.json'), 'utf8'));
  const log2Choose = (n, k) => { let s = 0; for (let i = 0; i < k; i += 1) s += Math.log2(n - i) - Math.log2(i + 1); return s; };
  for (const r of example.parameters.rows) {
    const bits = log2Choose(r.t, r.w) + r.w * Math.log2(r.s - 1);
    assert.equal(r.challengeBits, bits.toFixed(2), r.set);
    assert.ok(bits >= { 1: 128, 3: 192, 5: 256 }[r.category], `${r.set} reaches its category`);
  }
});

test('every asset URL carries the version of what it names', async () => {
  const { versions } = await assetVersions(ROOT);
  for (const [path, html] of pages) {
    for (const [, url] of html.replace(OWN_ADDRESSES, '').matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)) {
      const m = /^(?:\.\.\/)*([^?]+)\?v=([0-9a-f]{12})$/.exec(url.startsWith(BASE) ? url.slice(BASE.length) : url);
      assert.ok(m, `${path}: ${url} carries no version`);
      if (versions[m[1]]) assert.equal(m[2], versions[m[1]], `${path}: ${url} is stamped with a stale version`);
      else assert.ok(await stat(join(ROOT, m[1])).catch(() => null), `${path}: ${url} names no file`);
    }
  }
  for (const [path, text] of outputs.filter(([p]) => p.endsWith('.js'))) {
    const specifiers = [...text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g)].map((m) => m[1]);
    assert.equal(specifiers.length, importsOf(text, path).length);
    for (const spec of specifiers) assert.match(spec, /\?v=[0-9a-f]{12}$/, `${path}: ${spec} carries no version`);
  }
});

test('the sitemap lists every page but the 404 page, at its published address', async () => {
  const sitemap = outputs.find(([p]) => p === 'sitemap.xml')[1];
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const expected = pages.map(([p]) => p).filter((p) => p !== '404.html')
    .map((p) => new URL(p.replace(/(^|\/)index\.html$/, '$1'), site.url).href);
  assert.deepEqual([...locs].sort(), [...expected].sort());
  assert.match(outputs.find(([p]) => p === 'robots.txt')[1], new RegExp(`^Sitemap: ${site.url}sitemap\\.xml$`, 'm'));
});

test('every page but the 404 page has a social preview, and the image is the size it says', async () => {
  const png = await readFile(join(ROOT, site.image.path));
  assert.equal(png.subarray(1, 4).toString('latin1'), 'PNG');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [site.image.width, site.image.height]);
  assert.ok(png.length < 200 * 1024, 'the preview stays small');
  for (const [path, html] of pages) {
    if (path === '404.html') {
      assert.match(html, /<meta name="robots" content="noindex">/);
      assert.doesNotMatch(html, /property="og:/);
      continue;
    }
    for (const p of ['og:title', 'og:description', 'og:url', 'og:image', 'og:image:alt']) assert.match(html, new RegExp(`<meta property="${p}" content="[^"]+">`), `${path}: ${p}`);
    assert.match(html, new RegExp(`<meta property="og:image" content="${site.url}${site.image.path}">`));
  }
});

test('every page tells a search engine what it is: title, description, address, breadcrumb', () => {
  const unescape = (t) => t.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const seen = { title: new Map(), description: new Map() };
  for (const [path, html] of pages) {
    const canonical = [...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map((m) => m[1]);
    if (path === '404.html') { assert.deepEqual(canonical, [], 'a missing page has no address of its own'); continue; }
    // One address per page: a folder's index.html is the folder, as in the sitemap.
    assert.deepEqual(canonical, [new URL(path.replace(/(^|\/)index\.html$/, '$1'), site.url).href], path);
    const title = unescape(/<title>([^<]*)<\/title>/.exec(html)[1]);
    const description = unescape(/<meta name="description" content="([^"]*)">/.exec(html)[1]);
    assert.ok(title.endsWith(TITLE_SUFFIX) && textLength(title) <= SEARCH_BUDGETS.title + TITLE_SUFFIX.length, `${path}: title "${title}" (${textLength(title)})`);
    assert.ok(textLength(description) >= SEARCH_BUDGETS.descriptionMin && textLength(description) <= SEARCH_BUDGETS.description, `${path}: description is ${textLength(description)} characters wide`);
    for (const [kind, text] of [['title', title], ['description', description]]) {
      assert.ok(!seen[kind].has(text), `${path} and ${seen[kind].get(text)} share a ${kind}`);
      seen[kind].set(text, path);
    }
    const section = /^(schemes|concepts)\/(?!index\.html$)/.test(inLanguage(path)[1]);
    assert.equal(html.includes('itemtype="https://schema.org/BreadcrumbList"'), section, `${path}: breadcrumb`);
    if (!section) continue;
    assert.deepEqual([...html.matchAll(/<meta itemprop="position" content="(\d)">/g)].map((m) => m[1]), ['1', '2'], path);
    assert.equal([...html.matchAll(/itemprop="name"/g)].length, 2, path);
    if (path.startsWith('schemes/')) assert.match(html, /<p class="eyebrow">Post-quantum [^<]+<\/p>/, `${path}: the page says what it describes, not only its metadata`);
  }
});

test('every English page uses the words people search for, in its search text and on the page', () => {
  for (const [path, html] of pages) {
    if (inLanguage(path)[0]) continue;
    if (path === '404.html' || path === 'figures.html') continue;
    const [head, body] = html.split('<body>');
    const search = `${/<title>([^<]*)/.exec(head)[1]} ${/name="description" content="([^"]*)/.exec(head)[1]}`.toLowerCase();
    const text = body.replace(/<[^>]+>/g, ' ').toLowerCase();
    for (const word of ['post-quantum', 'cryptography', 'signature', 'scheme']) {
      assert.ok(search.includes(word), `${path}: neither title nor description says "${word}"`);
      assert.ok(text.includes(word), `${path}: the page never says "${word}"`);
    }
    for (const word of ['explained simply', 'plain english', 'for beginners', 'digital signature']) assert.ok(text.includes(word), `${path}: the page never says "${word}"`);
  }
});

test('a page and its translations name one another, and each says its language', () => {
  const alternates = (html) => [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => `${m[1]} ${m[2]}`);
  const byPath = new Map(pages);
  for (const [path, html] of pages) {
    const [language, own] = inLanguage(path);
    const open = `<html lang="${language?.tag ?? 'en'}"${language?.rtl ? ' dir="rtl"' : ''}>`;
    assert.ok(html.includes(open), `${path}: ${open}`);
    const there = languages.filter((l) => l.pages.includes(own));
    if (path === '404.html' || !there.length) { assert.deepEqual(alternates(html), [], path); continue; }
    const address = (p) => new URL(p.replace(/(^|\/)index\.html$/, '$1'), site.url).href;
    assert.deepEqual(alternates(html), [`en ${address(own)}`, `x-default ${address(own)}`, ...there.map((l) => `${l.hreflang} ${address(`${l.dir}/${own}`)}`)], path);
    // The menu offers each of them, and marks the one being read.
    const menu = /<details class="language-menu">[^]*?<\/details>/.exec(html)[0];
    assert.equal([...menu.matchAll(/<li>/g)].length, there.length + 1, path);
    assert.equal(/lang="([^"]+)" aria-current="true"/.exec(menu)[1], language?.tag ?? 'en', path);
    if (!language) { assert.doesNotMatch(html, /translation-note/, path); continue; }
    assert.ok(byPath.has(own));
    assert.match(html, /<p class="translation-note">[^<]+<a href="[^"]+" hreflang="en" lang="en">English<\/a><\/p>/, `${path}: says it is a machine translation, and links to the original`);
    // A link to a page this language lacks says that it is in English.
    for (const [, href, rest] of html.slice(html.indexOf('<main')).matchAll(/<a\b[^>]*?\shref="([^"#:]+\.html)[^"]*"([^>]*)>/g)) {
      const target = normalize(join(dirname(path), href));
      assert.equal(!inLanguage(target)[0], rest.includes('hreflang="en"'), `${path}: ${href}`);
    }
  }
});

test('the home page alone carries the Search Console token', () => {
  for (const [path, html] of pages) {
    const tokens = [...html.matchAll(/<meta name="google-site-verification" content="([^"]+)">/g)].map((m) => m[1]);
    assert.deepEqual(tokens, path === 'index.html' ? [site.googleVerification] : [], path);
  }
});

test('a page’s search text is plain, fits a search result and names its scheme', () => {
  const problems = (s, name) => { const errors = []; checkSearch(s, errors, name); return errors; };
  const good = { title: 'FAEST signature scheme explained', description: 'FAEST is a post-quantum signature scheme whose secret key is an AES key, in pictures.' };
  assert.deepEqual(problems(undefined, 'FAEST'), [], 'optional');
  assert.deepEqual(problems(good, 'FAEST'), []);
  assert.match(problems(good, 'UOV').join(), /must name UOV/);
  assert.match(problems({ ...good, title: 'x'.repeat(58) }).join(), /58 characters/);
  assert.match(problems({ ...good, description: 'x'.repeat(161) }).join(), /161 characters/);
  assert.match(problems({ ...good, description: 'Short.' }).join(), /at least/);
  assert.match(problems({ ...good, title: '*FAEST*' }).join(), /plain text/);
  assert.match(problems({ title: good.title }).join(), /description is required/);
  assert.match(problems({ ...good, keywords: 'a' }).join(), /unknown field/);
  assert.match(problems([]).join(), /object/);
});

test('the published files are the pages and their assets, nothing from the sources', async () => {
  const { publishedFiles } = await import('../lib/publish.mjs');
  const files = await publishedFiles(ROOT, pages.map(([p]) => p));
  for (const [p] of outputs) assert.ok(files.includes(p), `${p} is built but not published`);
  for (const f of files) {
    assert.doesNotMatch(f, /^(content|scripts|docs|\.github)\/|^\.|\.(md|json|mjs)$/, `${f} must not be published`);
    assert.ok(await stat(join(ROOT, f)).catch(() => null), `${f} does not exist`);
  }
});
