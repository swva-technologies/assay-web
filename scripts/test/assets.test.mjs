/* Cache busting: version stamps in import specifiers, and versions that
   follow the import graph. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assetVersions, importsOf, stamp, unstamped } from '../lib/assets.mjs';

test('stamps every relative specifier form, and only those', () => {
  const src = [
    "import { a } from './a.js';",
    "import './b.js';",
    "export { c } from \"../lib/c.js?v=000000000000\";",
    "const d = () => import('./d.js');",
    "import x from 'node:fs';",
    "const s = 'from ./e.js';",
  ].join('\n');
  const versions = { 'js/x/a.js': 'aaaaaaaaaaaa', 'js/x/b.js': 'bbbbbbbbbbbb', 'js/lib/c.js': 'cccccccccccc', 'js/x/d.js': 'dddddddddddd' };
  const out = stamp(src, 'js/x/m.js', versions);
  assert.match(out, /from '\.\/a\.js\?v=aaaaaaaaaaaa'/);
  assert.match(out, /import '\.\/b\.js\?v=bbbbbbbbbbbb'/);
  assert.match(out, /from "\.\.\/lib\/c\.js\?v=cccccccccccc"/);
  assert.match(out, /import\('\.\/d\.js\?v=dddddddddddd'\)/);
  assert.match(out, /from 'node:fs'/);
  assert.match(out, /'from \.\/e\.js'/, 'a string that is not a specifier is left alone');
  assert.equal(unstamped(out), unstamped(src));
  assert.deepEqual(importsOf(out, 'js/x/m.js'), ['js/x/a.js', 'js/x/b.js', 'js/lib/c.js', 'js/x/d.js']);
  assert.throws(() => stamp("import './missing.js';", 'js/m.js', versions), /not a module of the site/);
});

async function tree(files) {
  const dir = await mkdtemp(join(tmpdir(), 'assets-'));
  await mkdir(join(dir, 'css'));
  await mkdir(join(dir, 'js/lib'), { recursive: true });
  await writeFile(join(dir, 'css/site.css'), 'body{}');
  for (const [p, t] of Object.entries(files)) await writeFile(join(dir, p), t);
  return dir;
}

test('a change to an imported module changes the version of every module above it', async () => {
  const files = { 'js/app.js': "import('./fig.js');", 'js/fig.js': "import { f } from './lib/f.js';", 'js/lib/f.js': 'export const f = 1;', 'js/other.js': '1;' };
  const a = await tree(files);
  const b = await tree({ ...files, 'js/lib/f.js': 'export const f = 2;' });
  try {
    const [va, vb] = [(await assetVersions(a)).versions, (await assetVersions(b)).versions];
    for (const p of ['js/app.js', 'js/fig.js', 'js/lib/f.js']) assert.notEqual(va[p], vb[p], p);
    assert.equal(va['js/other.js'], vb['js/other.js']);
    assert.equal(va['css/site.css'], vb['css/site.css']);
    const stamped = Object.fromEntries((await assetVersions(a)).files);
    assert.equal(stamped['js/fig.js'], `import { f } from './lib/f.js?v=${va['js/lib/f.js']}';`);
    // Versions ignore the stamps already present: stamping is idempotent.
    await writeFile(join(a, 'js/fig.js'), stamped['js/fig.js']);
    assert.deepEqual((await assetVersions(a)).versions, va);
  } finally {
    await rm(a, { recursive: true });
    await rm(b, { recursive: true });
  }
});

test('an import cycle is refused', async () => {
  const dir = await tree({ 'js/a.js': "import './b.js';", 'js/b.js': "import './a.js';" });
  try { await assert.rejects(assetVersions(dir), /import cycle/); } finally { await rm(dir, { recursive: true }); }
});
