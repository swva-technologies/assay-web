import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  moduleName, leanImports, moduleDoc, parseLayering, checkLayer, parseGateSteps, parseContract,
  leadingComment, workflowUses, testCommand, deriveFile, isTracked, DERIVED_SCHEMA_ID,
} from '../lib/ingest.mjs';

const derived = JSON.parse(await readFile(new URL('../../content/derived/assay.json', import.meta.url), 'utf8'));
const library = JSON.parse(await readFile(new URL('../../content/assay.json', import.meta.url), 'utf8'));

test('module names come from paths, and nothing else is a module', () => {
  assert.equal(moduleName('Assay/Kat/Hex.lean'), 'Assay.Kat.Hex');
  assert.equal(moduleName('Assay.lean'), 'Assay');
  assert.throws(() => moduleName('Assay/../x.lean'));
  assert.throws(() => moduleName('scripts/x.sh'));
});

test('imports: every form the module system writes, and none inside comments', () => {
  const src = 'module\n-- import Fake.One\n/- import Fake.Two -/\npublic import Mathlib.Data.Nat\nimport Mathlib.Tactic.Ring\npublic meta import Lean.Elab\n/-! # T\n\nimport is a word here -/\n';
  assert.deepEqual(leanImports(src), ['Mathlib.Data.Nat', 'Mathlib.Tactic.Ring', 'Lean.Elab']);
});

test('a module docstring gives its heading and first paragraph', () => {
  assert.deepEqual(moduleDoc('/-!\n# Hex\n\nFirst  line\nsecond.\n\nMore.\n-/'), { title: 'Hex', summary: 'First line second.' });
  assert.deepEqual(moduleDoc('/-!\n# Import file\n\n* `A` — a list\n\nProse.\n-/'), { title: 'Import file', summary: 'Prose.' });
  assert.deepEqual(moduleDoc('def x := 1'), { title: '', summary: '' });
});

test('the layering script is read as it states its rules, and a layer is recomputed', () => {
  const script = `check "the harness" '(Init|Std)(\\.|$)|Assay\\.Kat\\.' \\\n  Assay/Kat Assay/Kat.lean\ncheck "one file" 'Mathlib(\\.|$)' Assay/SecurityLevel.lean\n`;
  const layers = parseLayering(script);
  assert.deepEqual(layers.map((l) => [l.name, l.paths]), [['the harness', ['Assay/Kat', 'Assay/Kat.lean']], ['one file', ['Assay/SecurityLevel.lean']]]);
  const modules = [
    { name: 'Assay.Kat', path: 'Assay/Kat.lean', imports: ['Assay.Kat.Hex'] },
    { name: 'Assay.Kat.Hex', path: 'Assay/Kat/Hex.lean', imports: ['Init.Data', 'Std'] },
    { name: 'Assay.KatOther', path: 'Assay/KatOther.lean', imports: ['Mathlib.Foo'] },
  ];
  assert.deepEqual(checkLayer(layers[0], modules), { files: 2, imports: 3, offending: [] });
  modules[1].imports.push('Mathlib.Data.Nat');
  assert.deepEqual(checkLayer(layers[0], modules).offending, [{ module: 'Assay.Kat.Hex', import: 'Mathlib.Data.Nat' }]);
  // grep -E 'import (Init|Std)(\.|$)' refuses Initial, and so does the recomputation.
  modules[1].imports = ['Initial'];
  assert.equal(checkLayer(layers[0], modules).offending.length, 1);
  assert.throws(() => parseLayering(`check "x" 'y' ../etc\n`));
});

test('every layer of Assay at the pin is respected, as its CI says', () => {
  assert.ok(derived.layers.length >= 5);
  for (const l of derived.layers) {
    const r = checkLayer(l, derived.modules);
    assert.ok(r.files > 0, l.name);
    assert.deepEqual(r.offending, [], l.name);
  }
});

test('gate steps, the contract and workflow calls', () => {
  const wf = 'jobs:\n  gates:\n    steps:\n      - uses: actions/checkout@x\n      - name: Build\n        run: lake build\n      - name: "No sorry"\n        run: x\n';
  assert.deepEqual(parseGateSteps(wf), [{ name: 'Build' }, { name: 'No sorry' }]);
  const plan = '## The scheme contract\n\n| # | Item | Status |\n|---|---|---|\n| 1 | A pinned target | |\n| 2 | The `chain` | done |\n\n## Milestones\n| 3 | not this | |\n';
  assert.deepEqual(parseContract(plan), [{ n: 1, item: 'A pinned target' }, { n: 2, item: 'The `chain`' }]);
  const calls = 'jobs:\n  a:\n    uses: o/r/.github/workflows/g.yml@abc\n  b:\n    uses: ./.github/workflows/h.yml\n  c:\n    uses: other/repo/.github/workflows/g.yml@v1\n';
  assert.deepEqual(workflowUses(calls, 'o/r'), ['.github/workflows/g.yml', '.github/workflows/h.yml']);
  assert.deepEqual(testCommand('    with:\n      test-command: >-\n        a &&\n        b c\n      other: 1\n'), ['a', 'b c']);
  assert.deepEqual(testCommand('      test-command: "x && y"\n'), ['x', 'y']);
});

test('leading comments skip the licence and the usage line', () => {
  const sh = '#!/usr/bin/env bash\n#\n# Assay - machine-checked cryptographic reference specifications\n# Copyright (C) 2026\n#\n# Does a thing,\n# carefully.\n#\n# Usage: x\nset -e\n';
  assert.equal(leadingComment(sh), 'Does a thing, carefully.');
  assert.equal(leadingComment('"""\ntool.py - checks a thing.\n"""\n'), 'tool.py - checks a thing.');
  assert.equal(deriveFile('gates/tool.py', '"""\ntool.py - checks a thing.\n"""\n', 'o/r').summary, 'Checks a thing.');
  assert.equal(leadingComment('/*\n * Lists:\n */\n'), 'Lists …');
  assert.ok(isTracked('gates/a.sh') && isTracked('template/x.lean') && !isTracked('Assay/x.lean') && !isTracked('gates/blob.bin'));
});

test('the snapshot is of the pinned commit, and complete', () => {
  assert.equal(derived.schema, DERIVED_SCHEMA_ID);
  assert.equal(derived.repository, library.assay.repository);
  assert.equal(derived.commit, library.assay.commit);
  assert.ok(derived.modules.length > 50);
  assert.ok(derived.modules.every((m) => /^Assay(\.\w+)*$/.test(m.name) && Number.isInteger(m.declarations)));
  assert.match(derived.gates.ci.url, /^https:\/\/github\.com\/swva-technologies\/assay\/actions\/runs\/\d+\/job\/\d+$/);
  assert.deepEqual(derived.gates.ci.steps.map((s) => s.name), derived.gates.steps.map((s) => s.name));
});
