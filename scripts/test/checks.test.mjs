import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runCheck, CHECKS } from '../../scripts/lib/checks.mjs';

const table = (rows) => ({ caption: 'x', columns: ['set', 'category', 't', 'w', 's'].map((key) => ({ key, label: key })), rows });

test('challenge space: LESS’s parameter sets reach 2^λ, with the map’s figures', async () => {
  const less = JSON.parse(await readFile(new URL('../../content/maps/less.json', import.meta.url), 'utf8'));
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

const pkTable = (rows) => ({ caption: 'x', columns: ['set', 'category', 'n', 'k', 'q', 's', 'pk'].map((key) => ({ key, label: key })), rows });

test('public-key size: LESS’s parameter sets have the sizes of its Table 4', async () => {
  const less = JSON.parse(await readFile(new URL('../../content/maps/less.json', import.meta.url), 'utf8'));
  const r = runCheck('public-key-size', less.parameters);
  assert.equal(r.meets, true);
  // Table 4 of the round-2 specification, typed in independently of the map.
  assert.deepEqual(r.rows.map((x) => x.value), ['13940 B', '41788 B', '97484 B', '35074 B', '105174 B', '65793 B', '197315 B']);
});

test('public-key size: counted by hand, and a wrong figure fails', () => {
  // n = 10, k = 4, q = 127: 4 · 6 · 7 = 168 bits = 21 bytes, a 2-byte pivot
  // mask, two matrices and a 16-byte seed: 2 · 23 + 16 = 62. q = 128 also
  // takes 7 bits; q = 129 takes 8, so 24 + 2 bytes a matrix.
  const ok = runCheck('public-key-size', pkTable([
    { set: 'a', category: 1, n: 10, k: 4, q: 127, s: 3, pk: 62 },
    { set: 'b', category: 1, n: 10, k: 4, q: 128, s: 3, pk: 62 },
    { set: 'c', category: 5, n: 10, k: 4, q: 129, s: 2, pk: 58 },
  ]));
  assert.equal(ok.meets, true);
  const off = runCheck('public-key-size', pkTable([{ set: 'd', category: 1, n: 10, k: 4, q: 127, s: 3, pk: 63 }]));
  assert.equal(off.meets, false);
  assert.deepEqual(off.rows[0], { set: 'd', value: '62 B', target: '63 B', meets: false });
});

test('public-key size: refuses tables it cannot read', () => {
  assert.throws(() => runCheck('public-key-size', pkTable([{ set: 'a', category: 2, n: 10, k: 4, q: 127, s: 3, pk: 1 }])), /category 2/);
  assert.throws(() => runCheck('public-key-size', pkTable([{ set: 'a', category: 1, n: 10, k: 10, q: 127, s: 3, pk: 1 }])), /below n/);
  assert.throws(() => runCheck('public-key-size', pkTable([{ set: 'a', category: 1, n: 10, k: 4, q: 1, s: 3, pk: 1 }])), /at least 2/);
  assert.throws(() => runCheck('public-key-size', pkTable([{ set: 'a', category: 1, n: 10, k: 4, q: 127, s: 3, pk: '62' }])), /whole number/);
});
