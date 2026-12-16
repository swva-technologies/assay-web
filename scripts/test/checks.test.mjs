import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runCheck, CHECKS } from '../../scripts/lib/checks.mjs';

const table = (rows) => ({ caption: 'x', columns: ['set', 'category', 't', 'w', 's'].map((key) => ({ key, label: key })), rows });

test('challenge space: LESS’s parameter sets reach 2^λ, with the manifest’s figures', async () => {
  const less = JSON.parse(await readFile(new URL('../../content/schemes/less.json', import.meta.url), 'utf8'));
  const r = runCheck('challenge-space', less.parameters);
  assert.equal(r.meets, true);
  assert.deepEqual(r.rows.map((x) => x.value), less.parameters.rows.map((x) => x.challengeBits));
  assert.deepEqual(r.rows.map((x) => x.target), ['2^128', '2^128', '2^128', '2^192', '2^192', '2^256', '2^256']);
});

test('challenge space: the comparison is exact at 2^λ', () => {
  // t = w and s = 3 count exactly 2^w challenges.
  const exact = runCheck('challenge-space', table([{ set: 'a', category: 1, t: 128, w: 128, s: 3 }]));
  assert.equal(exact.meets, true);
  assert.equal(exact.rows[0].value, '128.00');
  const short = runCheck('challenge-space', table([{ set: 'b', category: 1, t: 127, w: 127, s: 3 }, { set: 'c', category: 5, t: 345, w: 75, s: 2 }]));
  assert.equal(short.meets, false);
  assert.deepEqual(short.rows.map((x) => x.meets), [false, true]);
});

test('checks refuse tables they cannot read', () => {
  assert.throws(() => runCheck('challenge-space', table([{ set: 'a', category: 2, t: 1, w: 1, s: 2 }])), /category 2/);
  assert.throws(() => runCheck('challenge-space', table([{ set: 'a', category: 1, t: 1.5, w: 1, s: 2 }])), /whole number/);
  assert.throws(() => runCheck('challenge-space', table([{ set: 'a', category: 1, t: 4, w: 1, s: 1 }])), /at least 2/);
  assert.throws(() => runCheck('challenge-space', { columns: [{ key: 't' }], rows: [] }), /lacks set, category, w, s/);
  assert.throws(() => runCheck('nonsense', table([])), /no check/);
  assert.equal(runCheck('challenge-space', table([])).meets, false);
  for (const c of Object.values(CHECKS)) assert.ok(c.title && c.formula && c.columns.length);
});
