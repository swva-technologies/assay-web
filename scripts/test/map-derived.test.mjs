import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { joinMap, MAP_SCHEMA_ID } from '../lib/map.mjs';
import { ownership, derivedEdges, checkPattern } from '../lib/map-derived.mjs';

const library = JSON.parse(await readFile(new URL('../../content/assay.json', import.meta.url), 'utf8'));
const realDerived = JSON.parse(await readFile(new URL('../../content/derived/assay.json', import.meta.url), 'utf8'));
const realMap = JSON.parse(await readFile(new URL('../../content/maps/assay.json', import.meta.url), 'utf8'));

/* A small snapshot at the pinned commit. */
function snapshot() {
  return {
    id: 'fx',
    repository: library.assay.repository,
    commit: library.assay.commit,
    sources: { layering: 'scripts/check_layering.sh', gates: '.github/workflows/assay-gates.yml', contract: 'template/docs/PLAN.md' },
    modules: [
      { name: 'Assay.Kat', path: 'Assay/Kat.lean', imports: ['Assay.Kat.Hex', 'Assay.Vole.Core'], declarations: 0 },
      { name: 'Assay.Kat.Hex', path: 'Assay/Kat/Hex.lean', imports: ['Init'], declarations: 3 },
      { name: 'Assay.Kat.Runner', path: 'Assay/Kat/Runner.lean', imports: ['Assay.Kat.Hex'], declarations: 5 },
      { name: 'Assay.Vole.Core', path: 'Assay/Vole/Core.lean', imports: ['Mathlib.Algebra'], declarations: 4 },
      { name: 'Assay.Vole.Uses', path: 'Assay/Vole/Uses.lean', imports: ['Assay.Vole.Core', 'Assay.Kat.Hex'], declarations: 2 },
    ],
    files: [
      { path: 'template/ci.yml', uses: ['.github/workflows/assay-gates.yml'] },
      { path: 'template/Kat.lean', imports: ['Assay.Kat'] },
      { path: '.github/workflows/assay-gates.yml', uses: [] },
    ],
    layers: [
      { name: 'the harness', allowed: '(Init|Std)(\\.|$)|Assay\\.(Kat|Vole)\\.', paths: ['Assay/Kat', 'Assay/Kat.lean'] },
      { name: 'the vole layer', allowed: 'Mathlib(\\.|$)|Assay\\.(Vole|Kat)\\.', paths: ['Assay/Vole'] },
    ],
    gates: {
      steps: [{ name: 'Build' }, { name: 'Tests' }, { name: 'Naming' }],
      ci: { job: 'gates', url: 'https://github.com/swva-technologies/assay/actions/runs/1/job/2', steps: [
        { name: 'Build', conclusion: 'success' }, { name: 'Tests', conclusion: 'success' }, { name: 'Naming', conclusion: 'skipped' },
      ] },
    },
    contract: [{ n: 1, item: 'A pinned target' }],
  };
}

function map() {
  return {
    schema: MAP_SCHEMA_ID, id: 'fx', title: 'Fixture', subject: 'assay', derived: 'fx',
    summary: 'A fixture map of a library.', provenance: { author: 'Test' },
    lanes: [{ id: 'a', title: 'Tools' }, { id: 'b', title: 'Theory' }],
    blocks: [
      { id: 'kat', lane: 'a', kind: 'tool', title: 'Harness', status: 'outline', purpose: 'Runs tests.', owns: ['Assay.Kat', 'Assay.Kat.*'],
        goals: [{ id: 'small', text: 'It imports little.', layer: 'the harness' }, { id: 'ci', text: 'It builds.', gates: ['Build'] }] },
      { id: 'template', lane: 'a', kind: 'tool', title: 'Template', status: 'outline', purpose: 'Starts a repository.', owns: ['template/'] },
      { id: 'gates', lane: 'a', kind: 'tool', title: 'Gates', status: 'outline', purpose: 'Checks.', owns: ['.github/workflows/assay-gates.yml'] },
      { id: 'vole', lane: 'b', kind: 'library', title: 'VOLE', status: 'outline', purpose: 'Theory.', owns: ['Assay.Vole.*'],
        goals: [{ id: 'layer', text: 'It imports only Mathlib.', layer: 'the vole layer' }] },
    ],
    edges: [],
  };
}

const join = (m, d = snapshot()) => joinMap(m, { library, derived: d });

test('patterns', () => {
  for (const ok of ['Assay.Kat', 'Assay.Kat.*', 'template/', 'gates/axiom_audit.sh', '.github/workflows/']) assert.equal(checkPattern(ok), null, ok);
  for (const bad of ['Assay.*.Kat', 'assay.kat', '../etc/', 'a/../b', 7]) assert.notEqual(checkPattern(bad), null, String(bad));
});

test('ownership: the most specific pattern wins, and nothing that declares is left out', () => {
  const blocks = [{ id: 'x', owns: ['Assay.Kat.*'] }, { id: 'y', owns: ['Assay.Kat.Runner'] }, { id: 'z', owns: ['Assay.Vole.*', 'template/', '.github/workflows/'] }];
  const { owner, errors } = ownership(blocks, snapshot());
  assert.deepEqual(errors, []);
  assert.equal(owner.get('Assay.Kat.Hex'), 'x');
  assert.equal(owner.get('Assay.Kat.Runner'), 'y');
  assert.equal(owner.get('Assay.Kat'), undefined); // an import file may be loose
  const loose = ownership([{ id: 'x', owns: ['Assay.Kat.Hex'] }], snapshot());
  assert.match(loose.errors.join('\n'), /no block owns Assay\.Kat\.Runner, Assay\.Vole\.Core, Assay\.Vole\.Uses/);
  const clash = ownership([{ id: 'x', owns: ['Assay.Kat.*'] }, { id: 'y', owns: ['Assay.Kat.*'] }, { id: 'z', owns: ['Assay.Vole.*'] }], snapshot());
  assert.match(clash.errors.join('\n'), /owned by both x and y/);
  const none = ownership([...blocks, { id: 'w', owns: ['Assay.Nothing.*'] }], snapshot());
  assert.match(none.errors.join('\n'), /owns\[0\] Assay\.Nothing\.\* matches nothing/);
});

test('edges come from imports and workflow calls, not from import files', () => {
  const d = snapshot();
  const { owner } = ownership(map().blocks, d);
  const edges = derivedEdges(d, owner).map((e) => [e.from, e.to, e.shown]);
  assert.deepEqual(edges, [
    ['vole', 'kat', ['Assay.Vole.Uses imports Assay.Kat.Hex']],
    ['template', 'gates', ['template/ci.yml calls .github/workflows/assay-gates.yml']],
    ['template', 'kat', ['template/Kat.lean imports Assay.Kat']],
  ]);
  // Assay.Kat imports Assay.Vole.Core, but it is an import file: no edge.
});

test('the join draws what the source shows and refuses what it does not', () => {
  const { errors, model } = join(map());
  assert.deepEqual(errors, []);
  assert.equal(model.edges.length, 3);
  assert.ok(model.edges.every((e) => e.shown && e.type === 'uses'));
  const kat = model.blocks.find((b) => b.id === 'kat');
  assert.deepEqual(kat.goals.map((g) => g.verdict.verdict), ['checked', 'tested']);
  assert.deepEqual(kat.made.modules.map((x) => x.name), ['Assay.Kat', 'Assay.Kat.Hex', 'Assay.Kat.Runner']);

  const m = map();
  m.edges = [{ from: 'kat', to: 'vole', type: 'uses' }];
  assert.match(join(m).errors.join('\n'), /kat uses vole, but no import or workflow call in the source shows it/);
  m.edges = [{ from: 'kat', to: 'vole', type: 'uses', reading: true }];
  assert.deepEqual(join(m).errors, []);
});

test('a layer the imports break fails its goal; a skipped gate is no evidence', () => {
  const d = snapshot();
  d.modules[3].imports.push('Std.Data');
  const { model } = join(map(), d);
  const goal = model.blocks.find((b) => b.id === 'vole').goals[0];
  assert.equal(goal.verdict.verdict, 'fails');
  assert.deepEqual(goal.evidence[0].rows[0].detail, ['Assay.Vole.Core imports Std.Data']);

  const m = map();
  m.blocks[0].goals[1].gates = ['Naming'];
  assert.match(join(m).errors.join('\n'), /did not run .*it is no evidence/);
  m.blocks[0].goals[1].gates = ['Nope'];
  assert.match(join(m).errors.join('\n'), /no gate step "Nope"/);
  m.blocks[0].goals[1].gates = ['Build'];
  m.blocks[0].goals[0].layer = 'no such layer';
  assert.match(join(m).errors.join('\n'), /no layer "no such layer"/);
});

test('a failing gate fails the goals that cite it and warns every theorem verdict', () => {
  const d = snapshot();
  d.gates.ci.steps[0].conclusion = 'failure';
  const m = map();
  m.blocks[3].goals.push({ id: 'proof', text: 'A theorem holds.', establishedBy: ['vole-protocol'] });
  const { errors, model } = join(m, d);
  assert.deepEqual(errors, []);
  assert.equal(model.blocks[0].goals[1].verdict.verdict, 'fails');
  const proof = model.blocks[3].goals[1].verdict;
  assert.equal(proof.verdict, 'proved');
  assert.match(proof.warnings.join(), /the gate Build fails at the pinned commit/);
});

test('the snapshot must be the map\'s own, at the pinned commit', () => {
  assert.match(joinMap(map(), { library, derived: null }).errors.join(), /derived snapshot fx is missing/);
  assert.match(join(map(), { ...snapshot(), commit: '0'.repeat(40) }).errors.join(), /not the pinned/);
  const m = map();
  delete m.derived;
  assert.match(joinMap(m, { library }).errors.join('\n'), /owns needs the map's derived snapshot/);
  const s = map();
  s.subject = 'scheme';
  assert.match(checkKinds(s), /kind tool is for a map of Assay/);
});

function checkKinds(m) {
  return joinMap(m, { library, derived: snapshot() }).errors.join('\n');
}

test('the Assay map joins cleanly, and every module that declares something is on it', async () => {
  const concepts = (await readdir(new URL('../../content/concepts/', import.meta.url))).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5));
  const { errors, model } = joinMap(realMap, { library, concepts, derived: { ...realDerived, id: 'assay' } });
  assert.deepEqual(errors, []);
  const owned = new Set(model.blocks.flatMap((b) => b.made?.modules.map((x) => x.name) ?? []));
  for (const x of realDerived.modules) if (x.declarations > 0) assert.ok(owned.has(x.name), x.name);
  // Every goal has a verdict, and none of them rests on nothing.
  for (const b of model.blocks) for (const g of b.goals) assert.notEqual(g.verdict.verdict, 'none', `${b.id}.${g.id}`);
});
