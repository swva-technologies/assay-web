/* Concept pages and the links to them from scheme blocks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { checkConcept, checkManifest } from '../lib/schema.mjs';
import { buildSite } from '../build.mjs';

const read = async (p) => JSON.parse(await readFile(new URL(`../../${p}`, import.meta.url), 'utf8'));
const library = await read('content/assay.json');
const names = (await readdir(new URL('../../content/concepts/', import.meta.url))).filter((n) => n.endsWith('.json'));
const concepts = await Promise.all(names.map((n) => read(`content/concepts/${n}`)));
const base = concepts.find((c) => c.id === 'binary-fields');

test('every concept passes its checks', () => {
  for (const c of concepts) assert.deepEqual(checkConcept(c, library), [], c.id);
});

test('a concept is refused for an unknown claim, a specRef key it does not list, or a written section without a source', () => {
  const s0 = base.sections[1];
  const variant = (section) => ({ ...base, sections: [section] });
  assert.match(checkConcept(variant({ ...s0, claims: ['no-such-claim'] }), library).join(), /no Assay library claim/);
  assert.match(checkConcept(variant({ ...s0, specRef: '[nist] §1' }), library).join(), /cites \[nist\]/);
  assert.match(checkConcept(variant({ ...s0, specRef: undefined }), library).join(), /specRef/);
  assert.match(checkConcept({ ...base, references: {} }, library).join(), /references/);
  assert.match(checkConcept({ ...base, references: { x: { label: 'X', title: 'T', date: 'May 2001', url: 'https://example.org/' } } }, library).join(), /date/);
});

test('a block links a concept only in format 1.1, and only one that exists', async () => {
  const manifest = await read('scripts/test/fixtures/example-manifest.json');
  const ids = concepts.map((c) => c.id);
  assert.deepEqual(checkManifest(manifest, library, ids), []);
  assert.match(checkManifest({ ...manifest, schema: 'assay-web/scheme@1' }, library, ids).join(), /concept needs schema/);
  assert.match(checkManifest(manifest, library, ids.filter((i) => i !== 'binary-fields')).join(), /not a concept page/);
  const plain = { ...manifest, schema: 'assay-web/scheme@1', blocks: manifest.blocks.map(({ concept, ...b }) => b) };
  assert.deepEqual(checkManifest(plain, library, ids), [], 'a 1.0 manifest is still read');
});

test('built pages: a block links its concept, the concept lists the block, sources link their references', async () => {
  const pages = new Map(await buildSite());
  assert.match(pages.get('schemes/faest.html'), /<a href="\.\.\/concepts\/binary-fields\.html">Binary fields<\/a>/);
  assert.match(pages.get('concepts/binary-fields.html'), /<a href="\.\.\/schemes\/faest\.html#fields">FAEST: Binary fields<\/a>/);
  // A size check shows its value as it is; only a log2 is written as a power of two.
  assert.match(pages.get('schemes/faest.html'), /<td>4066 B<\/td><td>4066 B<\/td>/);
  assert.doesNotMatch(pages.get('schemes/faest.html'), /2\^4066/);
  assert.match(pages.get('concepts/binary-fields.html'), /Source: <a href="https:\/\/nvlpubs\.nist\.gov\/nistpubs\/fips\/nist\.fips\.197\.pdf" rel="noopener noreferrer">FIPS 197<\/a> §4\.2/);
  for (const c of concepts) assert.ok(pages.has(`concepts/${c.id}.html`), c.id);
  assert.match(pages.get('concepts/index.html'), /Seed trees/);
});
