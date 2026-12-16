/* The built site, page by page: what every page must carry, what none may
   carry, and that the committed pages are what the build makes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from '../build.mjs';
import { CSP } from '../lib/render.mjs';
import { STATUSES } from '../lib/schema.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const pages = await buildSite();
const library = JSON.parse(await readFile(join(ROOT, 'content/assay.json'), 'utf8'));
const manifests = await Promise.all((await readdir(join(ROOT, 'content/schemes'))).filter((n) => n.endsWith('.json'))
  .map(async (n) => JSON.parse(await readFile(join(ROOT, 'content/schemes', n), 'utf8'))));

/* Repositories a page may link to on GitHub: Assay, this site, and the
   sources manifests declare (which scripts/ground.mjs proves are public). */
const PUBLIC_REPOS = new Set(['swva-technologies/assay', 'swva-technologies/assay-web',
  ...manifests.flatMap((m) => Object.values(m.sources ?? {}).map((s) => s.repository))]);

test('the committed pages are exactly what the build makes', async () => {
  for (const [path, html] of pages) {
    assert.equal(await readFile(join(ROOT, path), 'utf8'), html, `${path} is stale: run node scripts/build.mjs`);
  }
});

for (const [path, html] of pages) {
  test(`${path}: security policy and markup hygiene`, () => {
    const head = html.slice(0, html.indexOf('</head>'));
    assert.ok(head.indexOf('http-equiv="Content-Security-Policy"') < head.indexOf('<script'), 'the CSP comes before any script');
    assert.ok(html.includes(`content="${CSP}"`), 'the exact policy');
    assert.match(head, /<meta name="referrer" content="strict-origin-when-cross-origin">/);
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/, 'no inline script');
    assert.doesNotMatch(html, /<style[\s>]/, 'no style element');
    assert.doesNotMatch(html, /\sstyle=/, 'no style attribute');
    assert.doesNotMatch(html, /\son[a-z]+=/i, 'no event-handler attribute');
    assert.doesNotMatch(html, /<(iframe|object|embed|form|base)\b/i);
    for (const [, src] of html.matchAll(/<(?:script|link|img)[^>]+(?:src|href)="([^"]+)"/g)) {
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
      const target = file ? normalize(join(dirname(path), file)) : path;
      const built = pages.find(([p]) => p === target);
      assert.ok(built || (await stat(join(ROOT, target)).catch(() => null)), `${path}: ${href} names no page`);
      if (anchor) assert.match(built[1], new RegExp(`\\sid="${anchor}"`), `${path}: ${href} names no anchor`);
    }
  });

  test(`${path}: names no private repository`, () => {
    // Scheme models kept in private repositories (assay-<scheme>) are never
    // named, linked or described here; assay-web and the shared assay-gates
    // workflow are the public exceptions.
    assert.doesNotMatch(html, /\bassay-(?!web\b|gates\b)[a-z0-9]/i);
  });

  test(`${path}: every cited claim shows its recorded status`, () => {
    for (const [, key, status, label] of html.matchAll(/<li data-claim="([^"]+)"><span class="status status-(\w+)">([^<]+)<\/span>/g)) {
      assert.equal(STATUSES[status], label, key);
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

test('LESS: the challenge-space column is recomputed, not typed', () => {
  const less = manifests.find((m) => m.id === 'less');
  const log2Choose = (n, k) => { let s = 0; for (let i = 0; i < k; i += 1) s += Math.log2(n - i) - Math.log2(i + 1); return s; };
  for (const r of less.parameters.rows) {
    const bits = log2Choose(r.t, r.w) + r.w * Math.log2(r.s - 1);
    assert.equal(r.challengeBits, bits.toFixed(2), r.set);
    assert.ok(bits >= { 1: 128, 3: 192, 5: 256 }[r.category], `${r.set} reaches its category`);
    assert.equal(r.k * 2, r.n, `${r.set}: k = n/2`);
  }
});
