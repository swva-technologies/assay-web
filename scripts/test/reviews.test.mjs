/* Review records hold to the text that was reviewed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkManifestReviews } from '../check-reviews.mjs';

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
