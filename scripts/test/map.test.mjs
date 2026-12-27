import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkMap, joinMap, mapOutline, MAP_SCHEMA_ID, BUDGETS } from '../../scripts/lib/map.mjs';

const library = JSON.parse(await readFile(new URL('../../content/assay.json', import.meta.url), 'utf8'));
const example = JSON.parse(await readFile(new URL('../../scripts/test/fixtures/example-map.json', import.meta.url), 'utf8'));

/* A small map of a group-action signature, citing real library claims. */
function fixture() {
  return {
    schema: MAP_SCHEMA_ID,
    id: 'fixture',
    title: 'A fixture',
    subject: 'scheme',
    family: 'Code-based signature',
    standardisation: 'A test fixture.',
    contentStatus: 'outline',
    summary: 'A signature from code equivalence, as a map of its blocks.',
    specification: { ...example.specification },
    provenance: { author: 'Test' },
    parameters: example.parameters,
    lanes: [
      { id: 'sign', title: 'Signing' },
      { id: 'parts', title: 'Building blocks' },
      { id: 'security', title: 'Security' },
    ],
    blocks: [
      {
        id: 'challenge', title: 'Fixed-weight challenge', kind: 'primitive', lane: 'parts', status: 'outline',
        purpose: 'Turns a hash into which rounds are opened, and with which key.',
        goals: [
          { id: 'count', text: 'The challenge space has $C(t, w) · (s − 1)^w$ elements.', establishedBy: ['sparse-challenge'] },
          { id: 'size', text: 'The challenge space has at least $2^λ$ elements.', check: 'challenge-space' },
        ],
      },
      {
        id: 'seed-tree', title: 'Seed tree', kind: 'primitive', lane: 'parts', status: 'outline',
        purpose: 'Publishes the seeds of the opened rounds in few hashes.',
        goals: [{ id: 'cover', text: 'The cover rebuilds exactly the revealed leaves.', establishedBy: ['seed-tree'] }],
      },
      {
        id: 'sign', title: 'Sign', kind: 'algorithm', lane: 'sign', status: 'outline',
        purpose: 'Commits, hashes, and answers the opened rounds.',
        goals: [{ id: 'nothing', text: 'Signing leaks nothing about the secret beyond what the public key does.' }],
      },
      {
        id: 'forgery', title: 'Forgery bound', kind: 'property', lane: 'security', status: 'outline',
        purpose: 'Bounds a forger’s success by the success of key recovery.',
        context: ['mce-problem'],
        goals: [{ id: 'bound', text: 'Forging reduces to recovering a key, up to the stated terms.', establishedBy: ['multikey-canon-bound'] }],
      },
      {
        id: 'mce', title: 'Code equivalence', kind: 'problem', lane: 'security', status: 'outline',
        purpose: 'Given two codes, find the monomial map between them.',
      },
    ],
    edges: [
      { from: 'sign', to: 'challenge', type: 'uses' },
      { from: 'sign', to: 'seed-tree', type: 'uses' },
      { from: 'forgery', to: 'mce', type: 'reduces-to', basis: 'multikey-canon-bound' },
    ],
  };
}

test('a well-formed map joins with its evidence', () => {
  const { errors, model } = joinMap(fixture(), { library });
  assert.deepEqual(errors, []);
  const goal = (b, g) => model.blocks.find((x) => x.id === b).goals.find((x) => x.id === g).verdict;
  assert.equal(goal('challenge', 'count').verdict, 'proved');
  assert.equal(goal('challenge', 'size').verdict, 'checked');
  assert.equal(goal('challenge', 'size').basis[0].rows.length, 4);
  assert.equal(goal('seed-tree', 'cover').verdict, 'proved');
  assert.equal(goal('sign', 'nothing').verdict, 'none');
  const bound = goal('forgery', 'bound');
  assert.equal(bound.verdict, 'proved');
  assert.deepEqual(bound.qualifiers, ['Proved (a bound on the multi-target problem modulo `H`)']);
  assert.equal(model.blocks.find((b) => b.id === 'challenge').summaryText, '1 proved, 1 checked');
  assert.equal(model.blocks.find((b) => b.id === 'mce').summaryText, 'no goals stated');
  assert.equal(model.edges[2].basis.ref, 'multikey-canon-bound');
  const outline = mapOutline(model);
  assert.equal(outline.length, 3 + 3);
  assert.match(outline[1], /^Building blocks: Fixed-weight challenge \(primitive; 1 proved, 1 checked\); Seed tree/);
  assert.equal(outline[5], 'Forgery bound reduces to Code equivalence.');
});

test('a definition among a claim’s names does not become a qualifier', () => {
  const m = fixture();
  m.blocks[3].goals[0].establishedBy = ['mce-problem'];
  const { errors, model } = joinMap(m, { library });
  assert.deepEqual(errors, []);
  const v = model.blocks[3].goals[0].verdict;
  assert.ok(!v.qualifiers.includes('Definition'));
});

/* Each contradiction between overlay and evidence is refused. */
const REFUSED = [
  ['an unknown claim', (m) => { m.blocks[0].goals[0].establishedBy = ['no-such-claim']; }, /no claim no-such-claim/],
  ['a definition as evidence', (m) => { m.blocks[0].goals[0].establishedBy = ['kat-scheme']; }, /is a interface, which establishes nothing/],
  ['a status word in a goal', (m) => { m.blocks[0].goals[0].text = 'The count is proved.'; }, /says "proved"/],
  ['a status word in a purpose', (m) => { m.blocks[1].purpose = 'A verified seed tree.'; }, /says "verified"/],
  ['an unknown check', (m) => { m.blocks[0].goals[1].check = 'vibes'; }, /check must be one of/],
  ['a check without its columns', (m) => { m.parameters = { caption: 'x', columns: [{ key: 'set', label: 'Set' }], rows: [{ set: 'a' }] }; }, /lacks category, t, w, s/],
  ['an inherited check name', (m) => { m.blocks[0].goals[1].check = 'constructor'; }, /check must be one of/],
  ['an inherited claim name', (m) => { m.blocks[0].goals[0].establishedBy = ['toString']; }, /no claim toString/],
  ['an inherited kind', (m) => { m.blocks[0].kind = 'hasOwnProperty'; }, /kind must be one of/],
  ['an inherited edge type', (m) => { m.edges[0].type = '__proto__'; }, /type must be one of/],
  ['an unknown lane', (m) => { m.blocks[0].lane = 'nowhere'; }, /lane "nowhere"/],
  ['a reduction to a non-problem', (m) => { m.edges[2].to = 'challenge'; }, /ends on a problem block; challenge is a primitive/],
  ['a reduction with no basis', (m) => { delete m.edges[2].basis; }, /cites the claim it rests on/],
  ['an edge to nowhere', (m) => { m.edges[0].to = 'ghost'; }, /to "ghost" is not a block/],
  ['a duplicate edge', (m) => { m.edges.push({ ...m.edges[0] }); }, /duplicate edge/],
  ['a basis and a reading', (m) => { m.edges[2].reading = true; }, /not both/],
  ['a long title', (m) => { m.blocks[0].title = 'x'.repeat(BUDGETS.blockTitle + 1); }, /the starting state allows 32/],
  ['a long purpose', (m) => { m.blocks[0].purpose = 'x '.repeat(80); }, /the starting state allows 140/],
  ['a long summary', (m) => { m.summary = 'y'.repeat(200); }, /the starting state allows 160/],
  ['an unknown kind', (m) => { m.blocks[0].kind = 'magic'; }, /kind must be one of/],
  ['a written block without layers', (m) => { m.blocks[0].status = 'written'; }, /plain and precise layers/],
  ['a refutation without a source', (m) => { m.blocks[0].goals[0].refutedBy = [{ text: 'no' }]; }, /https url of the publication/],
  ['a context that is not a claim', (m) => { m.blocks[3].context = ['nope']; }, /no claim nope/],
  ['a wrong schema', (m) => { m.schema = 'assay-web/map@0'; }, /schema must be/],
  ['a sourced claim from no source', (m) => { m.claims = { 'ex-a': { ...{ source: 'ex', status: 'proved', module: 'Ex/A.lean', declarations: ['Ex.a'], statement: 'A result.', surface: { 'Ex.a': 'Proved' } }, source: 'nowhere' } }; m.sources = { ex: { repository: 'example/model', commit: 'c'.repeat(40) } }; }, /source "nowhere" is not in/],
  ['a sourced claim that shadows a library claim', (m) => { m.sources = { ex: { repository: 'example/model', commit: 'c'.repeat(40) } }; m.claims = { 'seed-tree': { source: 'ex', status: 'proved', module: 'Ex/A.lean', declarations: ['Ex.a'], statement: 'A result.', surface: { 'Ex.a': 'Proved' } } }; }, /Assay's library has a claim of that id/],
  ['a sourced claim cited as context', (m) => { m.sources = { ex: { repository: 'example/model', commit: 'c'.repeat(40) } }; m.claims = { 'ex-a': { source: 'ex', status: 'proved', module: 'Ex/A.lean', declarations: ['Ex.a'], statement: 'A result.', surface: { 'Ex.a': 'Proved' }, lines: { 'Ex.a': 1 } } }; m.blocks[3].context = ['ex-a']; }, /context cites Assay's library only/],
  ['an ungrounded sourced claim', (m) => { m.sources = { ex: { repository: 'example/model', commit: 'c'.repeat(40) } }; m.claims = { 'ex-a': { ...{ source: 'ex', status: 'proved', module: 'Ex/A.lean', declarations: ['Ex.a'], statement: 'A result.', surface: { 'Ex.a': 'Proved' } }, surface: undefined } }; m.blocks[0].goals[0].establishedBy = ['ex-a']; }, /not grounded for Ex.a/],
];

for (const [name, change, pattern] of REFUSED) {
  test(`refused: ${name}`, () => {
    const m = fixture();
    change(m);
    const { errors, model } = joinMap(m, { library });
    assert.equal(model, null);
    assert.ok(errors.some((e) => pattern.test(e)), errors.join('\n'));
  });
}

test('text is escaped, never markup', () => {
  const m = fixture();
  m.blocks[4].title = 'P <script> & Q';
  const { errors, model } = joinMap(m, { library });
  assert.deepEqual(errors, []);
  assert.ok(mapOutline(model).some((l) => l.includes('P &lt;script&gt; &amp; Q')));
  assert.ok(!mapOutline(model).some((l) => l.includes('<script>')));
});

test('an ungrounded claim is refused', () => {
  const lib = structuredClone(library);
  delete lib.claims['seed-tree'].surface;
  const { errors } = joinMap(fixture(), { library: lib });
  assert.ok(errors.some((e) => /not grounded/.test(e)), errors.join('\n'));
});

test('a refutation makes the goal fail, and says where', () => {
  const m = fixture();
  m.blocks[1].goals[0].refutedBy = [{ text: 'A counterexample.', date: '2026-01-01', url: 'https://example.org/x' }];
  const { errors, model } = joinMap(m, { library });
  assert.deepEqual(errors, []);
  const v = model.blocks[1].goals[0].verdict;
  assert.equal(v.verdict, 'fails');
  assert.equal(v.basis[0].url, 'https://example.org/x');
});

test('checkMap alone reports shape problems without the library', () => {
  assert.deepEqual(checkMap(fixture()), []);
  assert.ok(checkMap({}).length > 5);
  assert.deepEqual(checkMap(null), ['map must be an object']);
});

/* The story and the anatomy (docs/MAP_FORMAT.md): pictures first, with the
   same rules as the rest of a map. */
const scene = { type: 'scene', title: 'A key', description: 'The signer holds a key.', rows: [{ items: [{ icon: 'key', label: 'key' }] }] };
const story = () => ({
  intro: 'The scheme in pictures.',
  acts: [{ id: 'sign', title: 'Sign', summary: 'The signer answers a challenge.', steps: [{ title: 'Commit', text: 'The signer commits.', figure: scene, blocks: ['sign'] }] }],
});

test('a story: every step has a picture, names real blocks, and gives no status', () => {
  const ok = fixture();
  ok.story = story();
  assert.deepEqual(joinMap(ok, { library }).errors, []);
  assert.equal(joinMap(ok, { library }).model.story.acts[0].steps[0].blocks[0], 'sign');

  const refuse = (change, pattern) => {
    const m = fixture();
    m.story = story();
    change(m.story);
    assert.match(joinMap(m, { library }).errors.join('\n'), pattern);
  };
  refuse((s) => { delete s.acts[0].steps[0].figure; }, /a step has a figure/);
  refuse((s) => { s.acts[0].steps[0].blocks = ['nowhere']; }, /"nowhere" is not a block of this map/);
  refuse((s) => { s.acts[0].steps[0].text = 'This step is proved.'; }, /says "proved"; a status is the verdict's to give/);
  refuse((s) => { s.acts[0].steps[0].analogy = 'A verified seal.'; }, /says "verified"/);
  refuse((s) => { s.acts[0].steps[0].figure = { ...scene, rows: [{ items: [{ icon: 'unicorn', label: 'key' }] }] }; }, /icon/);
  refuse((s) => { s.acts.push({ ...s.acts[0] }); }, /duplicate id sign/);
  refuse((s) => { s.acts[0].summary = 'x'.repeat(BUDGETS.actSummary + 1); }, /summary/);
  refuse((s) => { s.acts = []; }, /story\.acts lists 1 to 5 acts/);
});

test('an anatomy: its parts are the size check’s, in order, with the check’s lengths', async () => {
  const faest = JSON.parse(await readFile(new URL('../../content/maps/faest.json', import.meta.url), 'utf8'));
  const concepts = faest.blocks.map((b) => b.concept).filter(Boolean);
  const { errors, model } = joinMap(faest, { library, concepts });
  assert.deepEqual(errors, []);
  assert.equal(model.anatomy.sets.length, faest.parameters.rows.length);
  for (const [i, set] of model.anatomy.sets.entries()) {
    const row = faest.parameters.rows[i];
    assert.equal(set.set, row.set);
    const [pk, sig] = set.strings;
    // A string's total is the sum of its parts and the table's size.
    assert.equal(pk.total, row.pk);
    assert.equal(sig.total, row.sig);
    for (const s of set.strings) assert.equal(s.parts.reduce((n, p) => n + p.length, 0), s.total);
  }
  const refuse = (change, pattern) => {
    const m = structuredClone(faest);
    change(m.anatomy);
    assert.match(joinMap(m, { library, concepts }).errors.join('\n'), pattern);
  };
  refuse((a) => { a.strings[1].parts.reverse(); }, /anatomy\.strings\[1\]/);
  refuse((a) => { a.strings[1].parts.pop(); }, /anatomy\.strings\[1\]/);
  refuse((a) => { a.strings[0].check = 'sdith-soundness'; }, /anatomy\.strings\[0\]/);
  refuse((a) => { a.strings[0].parts[0].block = 'nowhere'; }, /nowhere/);
  refuse((a) => { a.unit = 'nibble'; }, /anatomy\.unit/);
});

test('a block’s icon is one of the site’s set', () => {
  const m = fixture();
  m.blocks[0].icon = 'key';
  assert.deepEqual(joinMap(m, { library }).errors, []);
  m.blocks[0].icon = 'unicorn';
  assert.match(joinMap(m, { library }).errors.join('\n'), /icon/);
});

test('a map’s own icon, shown on its card, is one of the site’s set', () => {
  const m = fixture();
  m.icon = 'grid';
  assert.deepEqual(joinMap(m, { library }).errors, []);
  m.icon = 'unicorn';
  assert.match(joinMap(m, { library }).errors.join('\n'), /^icon must be one of/m);
});

test('a goal cites a result from a source repository, linked at that repository\'s commit', () => {
  const m = fixture();
  m.sources = { ex: { repository: 'example/model', commit: 'c'.repeat(40) } };
  m.claims = { 'ex-a': { source: 'ex', status: 'proved', module: 'Ex/A.lean', declarations: ['Ex.a'], statement: 'A result.', surface: { 'Ex.a': 'Proved' } } };
  m.blocks[0].goals[0].establishedBy = ['ex-a'];
  const { errors, model } = joinMap(m, { library });
  assert.deepEqual(errors, []);
  const e = model.blocks[0].goals[0].evidence[0];
  assert.equal(e.repository, 'example/model');
  assert.equal(e.commit, 'c'.repeat(40));
  assert.equal(e.label, 'example/model');
  assert.equal(model.blocks[0].goals[0].verdict.verdict, 'proved');
});

test('a source lends a claim where it resolves, never its evidence', () => {
  const m = fixture();
  m.sources = { ex: { repository: 'example/model', commit: 'c'.repeat(40), status: 'proved', declarations: ['Ex.b'] } };
  m.claims = { 'ex-a': { source: 'ex', status: 'tested', module: 'Ex/A.lean', declarations: ['Ex.a'], statement: 'A result.', surface: { 'Ex.a': 'Tested' } } };
  m.blocks[0].goals[0].establishedBy = ['ex-a'];
  const { model } = joinMap(m, { library });
  const g = model.blocks[0].goals[0];
  assert.equal(g.evidence[0].claim.status, 'tested');
  assert.deepEqual(g.evidence[0].claim.declarations, ['Ex.a']);
  assert.notEqual(g.verdict.verdict, 'proved');
});
