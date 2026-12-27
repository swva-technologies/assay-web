/* Concept pages and the links to them from scheme blocks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { checkConcept, checkManifest, LEAD_BUDGET } from '../lib/schema.mjs';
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

test('every section of every concept has a one-sentence lead and a picture, and every concept an icon', () => {
  for (const c of concepts) {
    assert.ok(c.icon, `${c.id}: icon`);
    for (const s of c.sections) {
      assert.ok(typeof s.lead === 'string' && s.lead.length > 0, `${c.id}.${s.id}: lead`);
      assert.ok(s.figure, `${c.id}.${s.id}: figure`);
      assert.ok(s.figure.description.length > 40, `${c.id}.${s.id}: the figure has a text alternative in sentences`);
    }
  }
});

test('a concept is refused for an unknown icon, a lead that is too long or states a status, or a caption without a figure', () => {
  const s0 = base.sections[1];
  const variant = (section) => ({ ...base, sections: [section] });
  assert.match(checkConcept({ ...base, icon: 'no-such-icon' }, library).join(), /icon/);
  assert.match(checkConcept(variant({ ...s0, lead: 'x'.repeat(LEAD_BUDGET + 1) }), library).join(), /lead/);
  assert.match(checkConcept(variant({ ...s0, lead: 'Multiplication is proved correct.' }), library).join(), /lead/);
  assert.deepEqual(checkConcept(variant({ ...s0, lead: 'x'.repeat(LEAD_BUDGET) }), library), []);
  const { figure, ...bare } = s0;
  assert.match(checkConcept(variant(bare), library).join(), /figureCaption/);
  assert.match(checkConcept(variant({ ...s0, figure: { ...figure, rows: [] } }), library).join(), /figure/);
});

test('built concept pages: numbered sections with the lead, then the picture, then the text; jump links; no JavaScript needed', async () => {
  const pages = new Map(await buildSite());
  for (const c of concepts) {
    const html = pages.get(`concepts/${c.id}.html`);
    assert.match(html, /<nav class="page-jump"/, c.id);
    assert.match(html, /class="title-icon"/, c.id);
    for (const s of c.sections) {
      const at = html.indexOf(`id="${s.id}"`);
      assert.ok(at > 0, `${c.id}.${s.id}`);
      const rest = html.slice(at);
      const lead = rest.indexOf('class="section-lead"');
      const fig = rest.indexOf(`id="${s.id}-figure"`);
      const text = rest.indexOf('class="block-text"');
      assert.ok(lead > 0 && lead < fig && fig < text, `${c.id}.${s.id}: lead, picture, text in that order`);
      assert.ok(rest.slice(fig, text).includes('<svg class="diagram'), `${c.id}.${s.id}: the picture is drawn in the page`);
      assert.ok(html.includes(`href="#${s.id}"`), `${c.id}.${s.id}: jump link`);
    }
  }
  // Listings: every concept and scheme card carries its icon.
  for (const p of ['index.html', 'concepts/index.html', 'schemes/index.html']) assert.match(pages.get(p), /class="card card-pictured"/, p);
  assert.equal((pages.get('concepts/index.html').match(/class="card card-pictured"/g) ?? []).length, concepts.length);
});

test('splitting a section into shorter paragraphs keeps its sentences: no paragraph of a plain layer is a wall', () => {
  for (const c of concepts) for (const s of c.sections) for (const p of s.plain) {
    if (typeof p === 'string') assert.ok(p.length <= 420, `${c.id}.${s.id}: a plain paragraph of ${p.length} characters`);
  }
});
