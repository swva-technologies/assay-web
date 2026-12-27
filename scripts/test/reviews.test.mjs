/* Review records hold to the text that was reviewed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkManifestReviews, conceptAsManifest, mapAsManifest } from '../check-reviews.mjs';

const C1 = 'a'.repeat(40);
const library = { claims: { k: { status: 'proved', statement: 'S', lines: { x: 1 } } } };
const block = { id: 'b', status: 'written', plain: ['p'], precise: ['q'], specRef: 's', claims: ['k'] };
const manifest = (b, extra = {}) => ({ id: 'm', provenance: { author: 'A' }, blocks: [b], ...extra });
const history = (files) => (commit, path) => files[`${commit}:${path}`] ?? null;
const files = { [`${C1}:content/schemes/m.json`]: JSON.stringify(manifest(block)), [`${C1}:content/assay.json`]: JSON.stringify(library) };
const reviewed = { ...block, reviewed: { by: 'R', date: '2026-12-16', commit: C1 } };

test('a block reviewed at a commit passes while its text is unchanged', () => {
  const r = checkManifestReviews('content/schemes/m.json', manifest(reviewed, { errata: [{ date: '2026-12-17', text: 't' }] }), { claims: { k: { ...library.claims.k, lines: { x: 9 }, surface: { x: 'Proved' } } } }, history(files));
  assert.deepEqual(r.problems, [], 'recording the review, errata, lines and table wording change nothing reviewed');
  assert.equal(r.records, 1);
});

test('a changed block, or a changed claim it cites, is no longer reviewed', () => {
  assert.equal(checkManifestReviews('content/schemes/m.json', manifest({ ...reviewed, plain: ['changed'] }), library, history(files)).problems.length, 1);
  assert.equal(checkManifestReviews('content/schemes/m.json', manifest(reviewed), { claims: { k: { ...library.claims.k, statement: 'stronger' } } }, history(files)).problems.length, 1);
});

test('a review at a commit that does not have the file fails', () => {
  const r = checkManifestReviews('content/schemes/m.json', manifest({ ...block, reviewed: { by: 'R', date: '2026-12-16', commit: 'b'.repeat(40) } }), library, history(files));
  assert.match(r.problems[0], /does not exist/);
});

test('a page review covers the whole manifest', () => {
  const page = (b, extra) => manifest(b, { provenance: { author: 'A', reviewed: { by: 'R', date: '2026-12-16', commit: C1 } }, ...extra });
  assert.deepEqual(checkManifestReviews('content/schemes/m.json', page(block), library, history(files)).problems, []);
  assert.equal(checkManifestReviews('content/schemes/m.json', page(block, { summary: 'new' }), library, history(files)).problems.length, 1);
});

test('moving the pin a cited claim resolves at is a change to the reviewed text', () => {
  const pinned = { ...library, assay: { repository: 'swva-technologies/assay', commit: 'c'.repeat(40) } };
  const f = { ...files, [`${C1}:content/assay.json`]: JSON.stringify(pinned) };
  assert.deepEqual(checkManifestReviews('content/schemes/m.json', manifest(reviewed), pinned, history(f)).problems, []);
  const moved = { ...pinned, assay: { ...pinned.assay, commit: 'd'.repeat(40) } };
  assert.equal(checkManifestReviews('content/schemes/m.json', manifest(reviewed), moved, history(f)).problems.length, 1);
});

test('a whole-page review labels every written block as reviewed', async () => {
  const { readFile } = await import('node:fs/promises');
  const { mapPage } = await import('../lib/map-render.mjs');
  const { joinMap } = await import('../lib/map.mjs');
  const example = JSON.parse(await readFile(new URL('../../scripts/test/fixtures/example-map.json', import.meta.url), 'utf8'));
  const lib = JSON.parse(await readFile(new URL('../../content/assay.json', import.meta.url), 'utf8'));
  const { model } = joinMap({ ...example, provenance: { ...example.provenance, reviewed: { by: 'R', date: '2026-12-16', commit: C1 } } }, { library: lib, concepts: ['group-actions', 'fiat-shamir', 'seed-trees', 'binary-fields'] });
  const html = mapPage(model, lib);
  assert.doesNotMatch(html, /Not yet reviewed/);
  assert.equal([...html.matchAll(/Reviewed by R on 2026-12-16/g)].length, example.blocks.filter((b) => b.status === 'written').length);
});

test('a new specification version, or new diagram text, is a change to the reviewed text', () => {
  const spec = { title: 'T', version: '2.0', date: '2025-01-01', url: 'https://example.org' };
  const fig = { type: 'flow', nodes: [{ id: 'a', title: 'A', lines: ['old text'] }] };
  const b = { ...block, figure: fig };
  const f = { ...files, [`${C1}:content/schemes/m.json`]: JSON.stringify(manifest(b, { specification: spec })) };
  const r = { ...b, reviewed: { by: 'R', date: '2026-12-16', commit: C1 } };
  assert.deepEqual(checkManifestReviews('content/schemes/m.json', manifest(r, { specification: spec }), library, history(f)).problems, []);
  assert.equal(checkManifestReviews('content/schemes/m.json', manifest(r, { specification: { ...spec, version: '3.0' } }), library, history(f)).problems.length, 1);
  const edited = { ...r, figure: { ...fig, nodes: [{ ...fig.nodes[0], lines: ['new text'] }] } };
  assert.equal(checkManifestReviews('content/schemes/m.json', manifest(edited, { specification: spec }), library, history(f)).problems.length, 1);
});

test('a concept section is held to its text and to the references it follows', () => {
  const concept = (section, references = { r: { label: 'R', title: 'T', date: '2001', url: 'https://example.org/' } }) => ({ id: 'c', provenance: { author: 'A' }, references, sections: [section] });
  const section = { id: 's', status: 'written', plain: ['p'], precise: ['q'], specRef: '[r] §1', claims: ['k'] };
  const store = { [`${C1}:content/concepts/c.json`]: JSON.stringify(concept(section)), [`${C1}:content/assay.json`]: JSON.stringify(library) };
  const done = { ...section, reviewed: { by: 'R', date: '2026-12-16', commit: C1 } };
  const check = (c) => checkManifestReviews('content/concepts/c.json', c, library, history(store), conceptAsManifest);
  assert.deepEqual(check(concept(done)).problems, []);
  assert.equal(check(concept(done)).records, 1);
  assert.equal(check(concept({ ...done, plain: ['changed'] })).problems.length, 1);
  assert.equal(check(concept(done, { r: { label: 'R', title: 'T', date: '2023', url: 'https://example.org/' } })).problems.length, 1, 'a new edition of a reference');
});

test('a map\'s own claim, and the source commit it resolves at, are part of the reviewed text', () => {
  const src = { ex: { repository: 'example/model', commit: 'c'.repeat(40) } };
  const own = { 'ex-a': { source: 'ex', status: 'proved', statement: 'S' } };
  const mapBlock = { id: 'b', status: 'written', plain: ['p'], goals: [{ id: 'g', text: 't', establishedBy: ['ex-a'] }] };
  const map = (b, claims, sources) => ({ id: 'm', provenance: { author: 'A' }, blocks: [b], claims, sources });
  const at = history({ [`${C1}:content/maps/m.json`]: JSON.stringify(map(mapBlock, own, src)), [`${C1}:content/assay.json`]: JSON.stringify(library) });
  const rev = { ...mapBlock, reviewed: { by: 'R', date: '2026-12-27', commit: C1 } };
  const check = (claims, sources) => checkManifestReviews('content/maps/m.json', map(rev, claims, sources), library, at, mapAsManifest).problems.length;
  assert.equal(check(own, src), 0);
  assert.equal(check({ 'ex-a': { ...own['ex-a'], statement: 'stronger' } }, src), 1);
  assert.equal(check(own, { ex: { ...src.ex, commit: 'd'.repeat(40) } }), 1);
});
