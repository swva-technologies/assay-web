/* Cache busting. Every URL the site uses for its own CSS and JavaScript
   carries ?v=<hash>, so a deploy can never pair new HTML with an old asset
   held in a cache, nor a new module with an old module it imports.

   A module's version covers its own text and, through their versions, the
   text of every module it imports (a Merkle hash over the import graph): a
   change to js/lib/svg.js changes the version of every module that reaches
   it. The versions are written into the import specifiers of the modules
   themselves (`from '../lib/svg.js?v=…'`), so js/ is committed already
   stamped and `build.mjs --check` fails when a stamp is stale, exactly as it
   does for a stale page. Only relative specifiers are stamped; the site has
   no other kind. */

import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join, dirname, normalize } from 'node:path';

/* Static imports and re-exports (`from '…'`, bare `import '…'`) and dynamic
   imports of a string literal. Group 3 is the specifier, group 4 any stamp. */
const SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"?]+)(\?v=[0-9a-f]*)?\2/g;

const digest = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);

/** The module's text with every version stamp removed. */
export function unstamped(source) {
  return source.replace(SPECIFIER, (_, lead, q, path) => `${lead}${q}${path}${q}`);
}

/** The relative modules a module imports, as paths relative to the site root. */
export function importsOf(source, path) {
  return [...unstamped(source).matchAll(SPECIFIER)].map((m) => normalize(join(dirname(path), m[3])).replaceAll('\\', '/'));
}

/** Rewrite each relative specifier with the version of the module it names. */
export function stamp(source, path, versions) {
  return unstamped(source).replace(SPECIFIER, (_, lead, q, spec) => {
    const target = normalize(join(dirname(path), spec)).replaceAll('\\', '/');
    if (!versions[target]) throw new Error(`${path}: imports ${spec}, which is not a module of the site`);
    return `${lead}${q}${spec}?v=${versions[target]}${q}`;
  });
}

async function walk(root, dir, out) {
  for (const e of await readdir(join(root, dir), { withFileTypes: true })) {
    const path = `${dir}/${e.name}`;
    if (e.isDirectory()) await walk(root, path, out);
    else if (/\.(js|css)$/.test(e.name)) out.push(path);
  }
  return out;
}

/** Versions of every asset under css/ and js/, and the stamped text of each
    module. `written` is the text of the modules the build writes itself.
    Returns { versions: {path: hash}, files: [[path, text]] }. */
export async function assetVersions(root, written = {}) {
  const paths = [...new Set([...await walk(root, 'css', []), ...await walk(root, 'js', []), ...Object.keys(written)])].sort();
  const text = Object.fromEntries(await Promise.all(paths.map(async (p) => [p, written[p] ?? await readFile(join(root, p), 'utf8')])));
  const versions = {};
  const visiting = new Set();
  const version = (p) => {
    if (versions[p]) return versions[p];
    if (!(p in text)) throw new Error(`${p} is imported but does not exist`);
    if (visiting.has(p)) throw new Error(`import cycle through ${p}`);
    visiting.add(p);
    const deps = p.endsWith('.js') ? [...new Set(importsOf(text[p], p))].sort() : [];
    versions[p] = digest([unstamped(text[p]), ...deps.map((d) => `${d}@${version(d)}`)].join('\0'));
    visiting.delete(p);
    return versions[p];
  };
  for (const p of paths) version(p);
  const files = paths.filter((p) => p.endsWith('.js')).map((p) => [p, stamp(text[p], p, versions)]);
  return { versions, files };
}

/** Version of any other file served as it is (the favicon). */
export async function fileVersion(root, path) {
  return digest(await readFile(join(root, path)));
}
