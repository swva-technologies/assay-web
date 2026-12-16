import test from 'node:test';
import assert from 'node:assert/strict';
import { goalVerdict, itemVerdict, blockSummary, summaryText, VERDICT_ORDER, VERDICTS } from '../../scripts/lib/verdict.mjs';

/* Every combination of the evidence kinds (2^11 sets), against the rules of
   the plan (§3.2) written out a second time as a table: the first rule whose
   condition holds decides. */

const ITEMS = {
  proved: { kind: 'theorem', ref: 'p', status: 'proved', surface: { 'A.p': 'Proved' }, repository: 'o/r' },
  provedBound: { kind: 'theorem', ref: 'pb', status: 'proved', surface: { 'A.pb': 'Proved (a bound on the one-key problem)' }, repository: 'o/r' },
  assumption: { kind: 'theorem', ref: 'a', status: 'assumption', assumption: 'the relation is hard', surface: { 'A.a': 'Proved under assumption' }, repository: 'o/r' },
  testedClaim: { kind: 'theorem', ref: 'tc', status: 'tested', surface: { 'A.tc': 'Tested: a toy scheme passes' }, repository: 'o/r' },
  statement: { kind: 'theorem', ref: 's', status: 'statement', surface: { 'A.s': 'Statement only' }, repository: 'o/r' },
  definition: { kind: 'theorem', ref: 'd', status: 'definition', surface: { 'A.d': 'Definitions' }, repository: 'o/r' },
  checkMeets: { kind: 'check', ref: 'cm', meets: true, rows: [] },
  checkFails: { kind: 'check', ref: 'cf', meets: false, rows: [] },
  testPasses: { kind: 'test', ref: 'tp', passes: true },
  testFails: { kind: 'test', ref: 'tf', passes: false },
  refutation: { kind: 'refutation', ref: 'r', text: 'a published counterexample', url: 'https://example.org/r' },
};
const NAMES = Object.keys(ITEMS);

const RULES = [
  ['fails', (s) => s.has('refutation') || s.has('checkFails') || s.has('testFails')],
  ['proved', (s) => s.has('proved') || s.has('provedBound')],
  ['assumption', (s) => s.has('assumption')],
  ['checked', (s) => s.has('checkMeets')],
  ['tested', (s) => s.has('testedClaim') || s.has('testPasses')],
  ['stated', (s) => s.has('statement')],
  ['none', () => true],
];

test('every combination of evidence gets the verdict the rules give', () => {
  for (let mask = 0; mask < 2 ** NAMES.length; mask += 1) {
    const names = NAMES.filter((_, i) => mask & (1 << i));
    const set = new Set(names);
    const expected = RULES.find(([, holds]) => holds(set))[0];
    const v = goalVerdict(names.map((n) => ITEMS[n]));
    assert.equal(v.verdict, expected, names.join(' + ') || '(nothing)');
    assert.equal(v.label, VERDICTS[expected]);
    // The basis gives the verdict; nothing that gives a stronger one is left
    // out of it; what is open is strictly weaker.
    for (const e of v.basis) assert.equal(itemVerdict(e), expected);
    if (expected !== 'none') assert.ok(v.basis.length > 0);
    for (const e of v.open) assert.ok(VERDICT_ORDER.indexOf(itemVerdict(e)) > VERDICT_ORDER.indexOf(expected));
    // A definition establishes nothing, and adding one changes nothing.
    assert.ok(!v.basis.includes(ITEMS.definition) && !v.open.includes(ITEMS.definition));
  }
});

test('the absence of a proof is never a failure', () => {
  assert.equal(goalVerdict([]).verdict, 'none');
  assert.equal(goalVerdict([ITEMS.definition]).verdict, 'none');
  assert.equal(goalVerdict([ITEMS.statement]).verdict, 'stated');
  assert.equal(goalVerdict([{ kind: 'gate', ref: 'axiom audit', passes: false, repository: 'o/r' }]).verdict, 'none');
});

test('a Proved verdict keeps the table’s qualifiers word for word', () => {
  const v = goalVerdict([ITEMS.proved, ITEMS.provedBound, ITEMS.statement]);
  assert.deepEqual(v.qualifiers, ['Proved (a bound on the one-key problem)']);
  assert.deepEqual(v.open, [ITEMS.statement]);
  assert.deepEqual(goalVerdict([ITEMS.proved]).qualifiers, []);
});

test('proved under assumption names the assumption, and must have one', () => {
  const v = goalVerdict([ITEMS.assumption]);
  assert.deepEqual(v.assumptions, ['the relation is hard']);
  assert.throws(() => goalVerdict([{ ...ITEMS.assumption, assumption: ' ' }]), /must name its assumption/);
  // Every conditional proof's qualifier is kept, whatever the citation order.
  const worst = { ...ITEMS.assumption, ref: 'a2', surface: { 'A.a2': 'Proved under assumption (worst case)' } };
  for (const order of [[ITEMS.assumption, worst], [worst, ITEMS.assumption]]) {
    assert.deepEqual(goalVerdict(order).qualifiers, ['Proved under assumption (worst case)']);
  }
});

test('a failing gate warns on the verdicts resting on that repository; excluded theorems are not evidence', () => {
  const gate = { kind: 'gate', ref: 'axiom audit', passes: false, repository: 'o/r' };
  const v = goalVerdict([ITEMS.proved, gate]);
  assert.equal(v.verdict, 'proved');
  assert.match(v.warnings[0], /axiom audit fails/);
  assert.deepEqual(goalVerdict([ITEMS.proved, { ...gate, repository: 'x/y' }]).warnings, []);
  assert.deepEqual(goalVerdict([ITEMS.proved, { ...gate, passes: true }]).warnings, []);
  const sorry = { ...ITEMS.proved, excluded: 'depends on sorryAx' };
  const w = goalVerdict([sorry, ITEMS.statement]);
  assert.equal(w.verdict, 'stated');
  assert.match(w.warnings[0], /sorryAx/);
});

test('unknown evidence is refused', () => {
  assert.throws(() => goalVerdict([{ kind: 'opinion' }]), /unknown evidence kind/);
  assert.throws(() => goalVerdict([{ kind: 'check', ref: 'c' }]), /carries its result/);
  assert.throws(() => goalVerdict([{ kind: 'test', ref: 't', passes: 'yes' }]), /carries its result/);
  assert.throws(() => goalVerdict([{ kind: 'gate', ref: 'g' }]), /carries its result/);
});

test('a block is summarised as counts, strongest first, never one mark', () => {
  const vs = ['none', 'proved', 'tested', 'proved'].map((verdict) => ({ verdict }));
  const s = blockSummary(vs);
  assert.deepEqual(s.map((x) => [x.verdict, x.count]), [['proved', 2], ['tested', 1], ['none', 1]]);
  assert.equal(summaryText(s), '2 proved, 1 tested, 1 no evidence');
  assert.equal(summaryText(blockSummary([{ verdict: 'checked' }, { verdict: 'assumption' }])), '1 proved under assumption, 1 checked');
  assert.equal(summaryText([]), 'no goals stated');
});
