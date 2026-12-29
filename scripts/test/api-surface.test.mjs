/* The status cross-check: reading Assay's API table, and refusing a chip
   stronger than the table. The fixture copies the table's real shapes:
   relative names, code in parentheses, brace lists, unescaped pipes inside
   code, "Proved by", "is a definition", and section-relative modules. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseApiSurface, crossCheck, namesOf, statusCategory } from '../lib/api-surface.mjs';

const TABLE = `# API surface

## Reductions

| Declaration | Module | Status |
|-------------|--------|--------|
| \`ArePermEquivalent\`, \`arePermEquivalent_{refl,symm,trans}\` | \`Hardness/CodeEquivalence.lean\` | Proved |
| \`GIReducesToMonomialCE F\` (every field \`F\`) | \`Hardness/LinearCode.lean\` | Proved by \`GraphCode.graphCode_reducesToMonomialCE\` |
| \`diagCode\`, \`areMatrixCodeEquivalent_diagCode_iff\` | \`Hardness/DiagonalCode.lean\` | Proved (worst case) |

## Problem library

| Declaration | Module | Status |
|-------------|--------|--------|
| \`Assay.mceGenerable\`, \`exists_mceRel_iff\` | \`Problem/CodeEquivalence.lean\` | Proved; \`mceGenerable\` is a definition |

## VOLE in the head

Module paths are relative to \`Assay/Vole/\`.

| Declaration | Module | Status |
|-------------|--------|--------|
| \`Assay.Vole.hashBits\`, \`card_hashBits_eq_le\` (probability at most \`|K|^-m\`), \`gaSimTranscript\` | \`Consistency.lean\` | Proved |
| \`Assay.Vole.blockKeys\`, \`Accepts\` (the proof (in the ideal-VOLE model)) | \`Protocol.lean\` | Definitions |

## Harness

| Declaration | Module | Status |
|-------------|--------|--------|
| \`Assay.Kat.Harness.draws\` (seeds of \`PQCgenKAT_sign\`), \`messageLength\` | \`Harness.lean\` | Tested: the seed of test 0 |
| \`Assay.Kat.SignatureScheme\` | \`Scheme.lean\` | Interface |
`;
const rows = parseApiSurface(TABLE);
const claim = (status, module, ...declarations) => ({ status, module, declarations, statement: 's' });

test('reads names, modules and statuses as the table writes them', () => {
  assert.equal(rows.length, 8);
  assert.deepEqual(rows[0].names, ['ArePermEquivalent', 'arePermEquivalent_refl', 'arePermEquivalent_symm', 'arePermEquivalent_trans']);
  assert.deepEqual(rows[1].names, ['GIReducesToMonomialCE'], 'a name applied to arguments; code in parentheses is commentary');
  assert.deepEqual(rows[1].provers, ['GraphCode.graphCode_reducesToMonomialCE']);
  assert.deepEqual(rows[4].names, ['Assay.Vole.hashBits', 'card_hashBits_eq_le', 'gaSimTranscript'], 'an unescaped pipe inside code splits nothing');
  assert.equal(rows[4].status, 'Proved');
  assert.deepEqual(rows[5].names, ['Assay.Vole.blockKeys', 'Accepts'], 'nested parentheses');
  assert.deepEqual(rows.map((r) => r.category), ['proved', 'proved', 'proved', 'proved', 'proved', 'definition', 'tested', 'interface']);
  assert.deepEqual(rows[3].definitions, ['mceGenerable']);
  assert.equal(statusCategory('Proved under assumption (hardness of X)'), 'assumption');
  assert.equal(statusCategory('Statement only'), 'statement');
  assert.deepEqual(namesOf('`a`, (`b`), `c d`, `β = k`'), ['a', 'c']);
});

test('a chip that matches the table passes, and the table’s words are kept', () => {
  const ok = crossCheck(claim('proved', 'Assay/Hardness/DiagonalCode.lean', 'Assay.areMatrixCodeEquivalent_diagCode_iff'), rows);
  assert.deepEqual(ok.problems, []);
  assert.deepEqual(ok.surface, { 'Assay.areMatrixCodeEquivalent_diagCode_iff': 'Proved (worst case)' });
  assert.deepEqual(crossCheck(claim('tested', 'Assay/Kat/Harness.lean', 'Assay.Kat.Harness.messageLength'), rows).problems, [], 'relative names, section-relative modules');
  assert.deepEqual(crossCheck(claim('interface', 'Assay/Kat/Scheme.lean', 'Assay.Kat.SignatureScheme'), rows).problems, []);
  assert.deepEqual(crossCheck(claim('proved', 'Assay/Vole/Consistency.lean', 'Assay.Vole.card_hashBits_eq_le'), rows).problems, []);
});

test('an overstated chip fails', () => {
  const p = crossCheck(claim('proved', 'Assay/Kat/Harness.lean', 'Assay.Kat.Harness.draws'), rows).problems;
  assert.equal(p.length, 1);
  assert.match(p[0], /the chip says proved, the table says "Tested: the seed of test 0"/);
  assert.equal(crossCheck(claim('proved', 'Assay/Vole/Protocol.lean', 'Assay.Vole.Accepts'), rows).problems.length, 1, 'a definition is not proved');
});

test('a declaration missing from the table fails unless it is supporting', () => {
  const c = claim('proved', 'Assay/Vole/Consistency.lean', 'Assay.Vole.hashTags');
  assert.match(crossCheck(c, rows).problems[0], /not in the API table/);
  assert.deepEqual(crossCheck({ ...c, declarations: ['Assay.Vole.hashBits', 'Assay.Vole.hashTags'], supporting: ['Assay.Vole.hashTags'] }, rows).problems, []);
  assert.match(crossCheck(claim('proved', 'Assay/Hardness/CodeEquivalence.lean', 'Assay.Other.ArePermEquivalent_x'), rows).problems[0], /not in/, 'names match on whole components');
  assert.match(crossCheck({ ...claim('proved', 'Assay/Vole/Consistency.lean', 'Assay.Vole.hashBits'), supporting: ['Assay.Vole.hashBits'] }, rows).problems[0], /it is not "supporting"/);
  assert.match(crossCheck(claim('proved', 'Assay/Hardness/GraphCode.lean', 'Assay.ArePermEquivalent'), rows).problems[0], /not in/, 'the module must match too');
});

test('a theorem the table names as proving a row is proved, wherever it lives', () => {
  const r = crossCheck(claim('proved', 'Assay/Hardness/GraphCode.lean', 'Assay.GraphCode.graphCode_reducesToMonomialCE'), rows);
  assert.deepEqual(r.problems, []);
  assert.match(r.surface['Assay.GraphCode.graphCode_reducesToMonomialCE'], /^Proved by/);
});

test('a definition cited beside its theorem must be listed as one', () => {
  const c = claim('proved', 'Assay/Problem/CodeEquivalence.lean', 'Assay.mceGenerable', 'Assay.exists_mceRel_iff');
  assert.match(crossCheck(c, rows).problems[0], /calls it a definition; list it under "definitions"/);
  assert.deepEqual(crossCheck({ ...c, definitions: ['Assay.mceGenerable'] }, rows).problems, []);
  assert.match(crossCheck({ ...c, definitions: ['Assay.mceGenerable', 'Assay.exists_mceRel_iff'] }, rows).problems[0], /listed under "definitions"/);
});

test('a chip must rest on a name the table gives that status', () => {
  const onlyDef = { ...claim('proved', 'Assay/Problem/CodeEquivalence.lean', 'Assay.mceGenerable'), definitions: ['Assay.mceGenerable'] };
  assert.match(crossCheck(onlyDef, rows).problems[0], /no cited name has the status "proved"/);
  const onlySupporting = { ...claim('proved', 'Assay/Vole/Consistency.lean', 'Assay.Vole.hashTags'), supporting: ['Assay.Vole.hashTags'] };
  assert.match(crossCheck(onlySupporting, rows).problems[0], /no cited name/);
  assert.deepEqual(crossCheck(claim('definition', 'Assay/Vole/Protocol.lean', 'Assay.Vole.Accepts'), rows).problems, [], 'a definition chip on a definition');
});

test('a source repository\'s table names modules by their full path', () => {
  const rows = parseApiSurface('| Declaration | Module | Status |\n|---|---|---|\n| `Ex.a` | `Ex/A.lean` | Proved |\n');
  const c = { status: 'proved', module: 'Ex/A.lean', declarations: ['Ex.a'], statement: 's' };
  assert.deepEqual(crossCheck(c, rows), { problems: [], surface: { 'Ex.a': 'Proved' } });
});

test('a table may head its second column File instead of Module', () => {
  const files = parseApiSurface('| Declaration | File | Status |\n|---|---|---|\n| `polar_add` | `Assay/Multivariate/Quadratic.lean` | Proved |\n');
  assert.equal(files.length, 1);
  assert.deepEqual(files[0].names, ['polar_add']);
  assert.equal(files[0].status, 'Proved');
  assert.equal(parseApiSurface('| Functions | Module | What they compute | Status |\n|---|---|---|---|\n| `f` | `A.lean` | a sum | Proved |\n').length, 0, 'a table of another shape is not read');
});
