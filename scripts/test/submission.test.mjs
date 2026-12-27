/* Submissions (plan §7): the strict reader of content files, the pointer,
   the draft a repository gives, and the join of a scheme map with its
   repository's snapshot, on the fixture made by Assay's new_scheme_repo.sh
   with a Security module added in memory. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { readFileSync } from 'node:fs';
import { parseContentJson, forbiddenCharacter, LIMITS } from '../lib/content-json.mjs';
import { checkSubmission, submissionProblems, checkSchemeSnapshot, SUBMISSION_SCHEMA_ID } from '../lib/submission.mjs';
import { deriveScheme } from '../lib/scheme-repo.mjs';
import { draftMap } from '../lib/draft-map.mjs';
import { checkMap, joinMap, TO_WRITE, reservedId } from '../lib/map.mjs';
import { mapPage } from '../lib/map-render.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const FIXTURE = new URL('./fixtures/assay-example/', import.meta.url).pathname;
const REPO = 'example/assay-example';
const C1 = '1'.repeat(40);
const library = JSON.parse(await readFile(join(ROOT, 'content/assay.json'), 'utf8'));

async function tree(dir, base = dir, out = new Map()) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await tree(p, base, out);
    else out.set(relative(base, p).split('\\').join('/'), await readFile(p, 'utf8'));
  }
  return out;
}
const files = await tree(FIXTURE);
files.set('Example/Security.lean', `module

public import Example.Parameters

/-!
# Security bounds

What a forger can do, bounded by key recovery. [A link](https://example.org/x) in a title is text.
-/

@[expose] public section

namespace Example

/-- Honest signatures verify. -/
theorem sign_verify (p : ParamSet) : p = p := by
  rfl

end Example
`);
files.set('Example.lean', `${files.get('Example.lean').trimEnd()}\npublic import Example.Security\n`);
files.set('docs/API_SURFACE.md', `${files.get('docs/API_SURFACE.md').trimEnd()}\n| \`Example.sign_verify\` | \`Example/Security.lean\` | Proved |\n`);
const snapshot = { ...deriveScheme({ repository: REPO, commit: C1, files }), ci: null, id: 'example' };
const SPEC = { title: 'Example: a signature', version: '1.0', date: '2026-01-01', url: 'https://example.org/example.pdf' };
const pointer = { schema: SUBMISSION_SCHEMA_ID, id: 'example', repository: REPO, commit: C1, contact: '@someone' };

/** The draft with every text its author must write written. */
function finished() {
  const { map } = draftMap(snapshot, { id: 'example', contact: '@someone', title: 'Example', specification: SPEC });
  const fill = (v) => (typeof v === 'string' ? (v.includes(TO_WRITE) ? 'Written by the author.' : v)
    : Array.isArray(v) ? v.map(fill) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v);
  return fill(map);
}

test('content files: every file under content/ reads as JSON.parse reads it', async () => {
  for (const dir of ['maps', 'schemes', 'concepts', 'derived', 'figures']) {
    for (const n of (await readdir(join(ROOT, 'content', dir)).catch(() => [])).filter((x) => x.endsWith('.json'))) {
      const text = await readFile(join(ROOT, 'content', dir, n), 'utf8');
      assert.deepEqual(parseContentJson(text, n, { maxBytes: LIMITS.derived }), JSON.parse(text), n);
    }
  }
});

test('content files: duplicate keys, hidden characters, size and depth are refused', () => {
  assert.throws(() => parseContentJson('{"id":"a","id":"b"}', 'f'), /key "id" appears twice/);
  assert.throws(() => parseContentJson('{"a":{"x":1,"x":1}}', 'f'), /\$\.a: key "x" appears twice/);
  // Escaped or raw, in a value or in a key.
  assert.throws(() => parseContentJson('{"url":"https://a.org/\\u202egnp.exe"}', 'f'), /\$\.url contains U\+202E/);
  assert.throws(() => parseContentJson('{"id":"a\u200bb"}', 'f'), /U\+200B/);
  assert.throws(() => parseContentJson('{"k\\u2066":1}', 'f'), /key contains U\+2066/);
  assert.throws(() => parseContentJson('{"t":"a\\u0007"}', 'f'), /U\+0007/);
  assert.throws(() => parseContentJson('{"t":"\\u061c"}', 'f'), /U\+061C/);
  assert.doesNotThrow(() => parseContentJson('{"t":"line\\nnext\\ttab, café, ≤ 2^λ"}', 'f'));
  assert.throws(() => parseContentJson(`"${'a'.repeat(LIMITS.content)}"`, 'f'), /bytes; the limit is/);
  assert.throws(() => parseContentJson(`${'['.repeat(40)}${']'.repeat(40)}`, 'f'), /nesting deeper/);
  for (const bad of ['{"a":1,}', '[1 2]', '{"a":01}', "{'a':1}", '{"a":1} {}', '', '{"a":"\n"}']) assert.throws(() => parseContentJson(bad, 'f'), Error, bad);
  const proto = parseContentJson('{"__proto__":{"polluted":true}}', 'f');
  assert.equal(Object.getPrototypeOf(proto), Object.prototype);
  assert.equal({}.polluted, undefined);
  assert.equal(forbiddenCharacter('plain'), null);
});

test('a pointer is five fields: a public repository at a full commit, and a handle', () => {
  assert.deepEqual(checkSubmission(pointer), []);
  const bad = (change, pattern) => assert.match(checkSubmission({ ...pointer, ...change }).join('\n'), pattern);
  bad({ reviewed: true }, /unknown field "reviewed"/);
  bad({ commit: 'main' }, /full 40-hex commit/);
  bad({ commit: C1.slice(0, 7) }, /full 40-hex commit/);
  bad({ repository: 'https://github.com/a/b' }, /owner\/name/);
  bad({ repository: 'a/..' }, /owner\/name/);
  bad({ repository: 'swva-technologies/assay' }, /this site's own sources/);
  bad({ contact: 'someone@example.org' }, /GitHub handle/);
  bad({ contact: '@-x' }, /GitHub handle/);
  bad({ id: 'Example' }, /id must match/);
  bad({ schema: 'assay-web/submission@2' }, /schema must be/);
  assert.match(checkSubmission([]).join(), /an object/);
});

test('a pointer needs its scheme map and its snapshot, with one id', () => {
  const map = finished();
  assert.deepEqual(submissionProblems(pointer, { maps: [map], snapshots: ['example'] }), []);
  assert.match(submissionProblems(pointer, { maps: [], snapshots: ['example'] }).join(), /no map content\/maps\/example\.json/);
  assert.match(submissionProblems(pointer, { maps: [{ ...map, subject: 'assay' }], snapshots: ['example'] }).join(), /not a scheme map/);
  assert.match(submissionProblems(pointer, { maps: [{ ...map, derived: 'assay' }], snapshots: ['example'] }).join(), /joins its own, example/);
  assert.match(submissionProblems(pointer, { maps: [map], snapshots: [] }).join(), /submissions\.mjs --write/);
});

test('a scheme snapshot is checked for the shape the join reads', () => {
  assert.deepEqual(checkSchemeSnapshot(snapshot), []);
  assert.match(checkSchemeSnapshot({ ...snapshot, modules: [{ name: 'X', path: '../x.lean', imports: [], declarations: [] }] }).join(), /modules\[0\]/);
  assert.match(checkSchemeSnapshot({ ...snapshot, modules: [{ name: 'X', path: 'X.lean', imports: ['<b>'], declarations: [] }] }).join(), /modules\[0\]/);
  assert.match(checkSchemeSnapshot({ ...snapshot, commit: 'main' }).join(), /repository and commit/);
});

test('the draft: a block per part, owning its modules, and the API table’s theorems as proposals', () => {
  const { map, submission, notes } = draftMap(snapshot, { id: 'example', contact: '@someone', title: 'Example', specification: SPEC });
  assert.deepEqual(submission, pointer);
  assert.deepEqual(map.blocks.map((b) => [b.id, b.kind, b.owns, b.status]), [
    ['parameters-2', 'data', ['Example.Parameters'], 'outline'],
    ['security', 'property', ['Example.Security'], 'outline'],
  ]);
  assert.equal(map.blocks[1].title, 'Security bounds');
  assert.equal(map.blocks[1].purpose, 'What a forger can do, bounded by key recovery.');
  assert.equal(map.derived, 'example');
  assert.ok(map.blocks.every((b) => !b.goals), 'no goal is stated for the author');
  // Its only problems are the texts left to write, each named.
  const problems = checkMap(map);
  assert.ok(problems.length > 0 && problems.every((p) => p.includes(`still says "${TO_WRITE}"`)), problems.join('\n'));
  assert.ok(problems.some((p) => p.startsWith('family')));
  assert.match(notes, /`Example\.sign_verify`: Proved\./);
  assert.match(notes, /### Security bounds \(`security`, property\)/);
  assert.throws(() => draftMap(snapshot, { id: 'example', contact: '@someone', title: 'Example', specification: { ...SPEC, url: undefined } }), /url is required/);
});

test('the draft never writes a status word or a text past its budget', () => {
  const loud = { ...snapshot, modules: snapshot.modules.map((m) => ({ ...m, title: 'Everything here is proved', summary: `${'word '.repeat(80)}.` })) };
  const { map } = draftMap(loud, { id: 'example', contact: '@someone', title: 'Example', specification: SPEC });
  for (const b of map.blocks) {
    assert.doesNotMatch(b.title, /proved/i);
    assert.ok(b.purpose.startsWith(TO_WRITE) || b.purpose.length <= 140, b.purpose);
  }
});

test('the join: a finished draft joins its repository’s snapshot, and the page names it', () => {
  // A module title is the repository's own words: a link in it is shown as text.
  const linked = { ...snapshot, modules: snapshot.modules.map((m) => (m.name === 'Example.Security' ? { ...m, title: '[Security](https://example.org/x) bounds' } : m)) };
  const { errors, model } = joinMap(finished(), { library, derived: linked, submission: pointer });
  assert.deepEqual(errors, []);
  const sec = model.blocks.find((b) => b.id === 'security');
  assert.deepEqual(sec.made.modules.map((m) => [m.name, m.declarations]), [['Example.Security', 1]]);
  // The edge comes from the import, not from the overlay.
  assert.ok(model.edges.some((e) => e.from === 'security' && e.to === 'parameters-2' && e.type === 'uses' && e.shown?.length));
  const html = mapPage(model, library);
  assert.ok(html.includes(`<dt>Reference</dt><dd><a href="https://github.com/${REPO}/tree/${C1}"`));
  assert.ok(html.includes(`>${REPO} at <code>1111111</code></a>.</p></details>`), 'what a block is made of says where it was read');
  assert.ok(html.includes('</code></a>: Security bounds <span class="decl-kind">'), 'the title, as text');
  const links = [...html.matchAll(/\shref="(https:[^"]*)"/g)].map(([, h]) => new URL(h).href);
  assert.ok(links.length > 0 && !links.some((h) => h === new URL('https://example.org/x').href), 'and no link to where the title pointed');
});

test('the join refuses a scheme snapshot that is not its submission’s', () => {
  const map = finished();
  const fails = (opts, pattern) => assert.match(joinMap(map, { library, ...opts }).errors.join('\n'), pattern);
  fails({ derived: snapshot, submission: null }, /joins the snapshot of its submission/);
  fails({ derived: snapshot, submission: { ...pointer, commit: '2'.repeat(40) } }, /not the pinned example\/assay-example@2222/);
  fails({ derived: { ...snapshot, repository: 'other/repo' }, submission: pointer }, /is of other\/repo/);
  fails({ derived: null, submission: pointer }, /submissions\.mjs --write/);
  const assaySnapshot = JSON.parse(readFileSync(join(ROOT, 'content/derived/assay.json'), 'utf8'));
  fails({ derived: { ...assaySnapshot, id: 'example' }, submission: pointer }, /is a snapshot of Assay; this is a map of a scheme/);
  const withLayer = { ...map, blocks: map.blocks.map((b, i) => (i ? b : { ...b, goals: [{ id: 'g', text: 'The parameters are only data.', layer: 'Kat' }] })) };
  assert.match(joinMap(withLayer, { library, derived: snapshot, submission: pointer }).errors.join('\n'), /layer and gates are read from Assay's own snapshot/);
  const loose = { ...map, blocks: map.blocks.filter((b) => b.id !== 'security') };
  assert.match(joinMap(loose, { library, derived: snapshot, submission: pointer }).errors.join('\n'), /no block owns Example\.Security/);
});

test('the draft gives every block a free id, never one the page uses, and always ends', () => {
  const S = 'Abcdefghijklmnopqrstuvwxyzabcdefghij'; // 36 characters
  const mod = (name) => ({ name, path: `${name.split('.').join('/')}.lean`, imports: [], title: null, summary: null, declarations: [{ name: 'x', line: 1 }] });
  const colliding = { ...snapshot, libraries: [{ name: 'L', roots: ['A', 'B', 'C', 'D'] }], surface: [], paramSets: { sets: [] },
    modules: [mod(`A.${S}_3`), mod(`B.${S}`), mod(`C.${S}`), mod('D.Map')] };
  const { map } = draftMap(colliding, { id: 'example', contact: '@someone', title: 'Example', specification: SPEC });
  const ids = map.blocks.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length, ids.join());
  assert.ok(!ids.includes('map'), 'the page’s own id is not a block’s');
  // With parameter sets, the parameter table and its block both appear on the page, once each.
  const withSets = { ...snapshot, paramSets: { sets: [{ name: 'Set-1', publicKeyBytes: 32 }], unread: 0, found: true } };
  const { map: drafted } = draftMap(withSets, { id: 'example', contact: '@someone', title: 'Example', specification: SPEC });
  const fill = (v) => (typeof v === 'string' ? (v.includes(TO_WRITE) ? 'Written by the author.' : v)
    : Array.isArray(v) ? v.map(fill) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v);
  const { errors, model } = joinMap(fill(drafted), { library, derived: snapshot, submission: pointer });
  assert.deepEqual(errors, []);
  const pageIds = [...mapPage(model, library).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(pageIds).size, pageIds.length, 'ids on the page are unique');
});

test('a map refuses a block id the page itself uses', () => {
  const map = finished();
  // Exact ids, prefixes of them, and ids inside the namespaces the page
  // generates ids in (the layouts' arrow markers, the overview figure).
  for (const id of ['parameters', 'map', 'overview', 'limits', 'blocks', 'theme', 'large', 'large-arrow-c0', 'narrow-arrow-c7', 'wide-x', 'overview-figure-title']) {
    const m = { ...map, blocks: map.blocks.map((b, i) => (i ? b : { ...b, id })) };
    assert.match(checkMap(m).join('\n'), new RegExp(`id ${id} meets an id the page itself uses`));
  }
});

test('a drafted part named after a layout moves out of its namespace, and the draft ends', () => {
  const mod = (name) => ({ name, path: `${name.split('.').join('/')}.lean`, imports: [], title: null, summary: null, declarations: [{ name: 'x', line: 1 }] });
  const named = { ...snapshot, libraries: [{ name: 'L', roots: ['A', 'B', 'C', 'D'] }], surface: [], paramSets: { sets: [] },
    modules: [mod('A.Large'), mod('B.Large'), mod('C.WideArrow'), mod('D.OverviewFigure')] };
  const { map } = draftMap(named, { id: 'example', contact: '@someone', title: 'Example', specification: SPEC });
  const ids = map.blocks.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length, ids.join());
  for (const id of ids) assert.ok(!reservedId(id), `${id} is free`);
});
