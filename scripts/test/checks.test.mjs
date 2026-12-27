import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runCheck, CHECKS } from '../../scripts/lib/checks.mjs';

const table = (rows) => ({ caption: 'x', columns: ['set', 'category', 't', 'w', 's'].map((key) => ({ key, label: key })), rows });

test('challenge space: the example parameter sets reach 2^λ, with the map’s figures', async () => {
  const example = JSON.parse(await readFile(new URL('../../scripts/test/fixtures/example-map.json', import.meta.url), 'utf8'));
  const r = runCheck('challenge-space', example.parameters);
  assert.equal(r.meets, true);
  assert.deepEqual(r.rows.map((x) => x.value), example.parameters.rows.map((x) => x.challengeBits));
  assert.deepEqual(r.rows.map((x) => x.target), ['2^128', '2^128', '2^192', '2^256']);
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

test('FAEST sizes: Table 3.2 of the specification, and a hand count', async () => {
  const rowsTable = (rows) => ({ caption: 'x', columns: Object.keys(rows[0]).map((key) => ({ key, label: key })), rows });
  const faest = JSON.parse(await readFile(new URL('../../content/maps/faest.json', import.meta.url), 'utf8'));
  for (const id of ['faest-signature-size', 'faest-public-key-size']) {
    const r = runCheck(id, faest.parameters);
    assert.equal(r.meets, true, id);
    assert.equal(r.rows.length, 12, id);
  }
  // FAEST-128s, term by term (§3.1): corrections and d, gate corrections,
  // VOLE check, ZK check, tree opening, leaf commitments, chall3, iv, ctr.
  const bits = 11 * 960 + 10 * 312 + 4 * 128 + 6 * 128 + 102 * 128 + 3 * 128 * 11 + 128 + 128 + 32;
  assert.equal(bits, 32528);
  const one = (sig) => runCheck('faest-signature-size', rowsTable([{ set: 'x', lambda: 128, tau: 11, ell: 960, topen: 102, nleafcom: 3, nmult: 312, sig }]));
  assert.equal(one(bits / 8).meets, true);
  assert.equal(one(bits / 8 + 1).meets, false);
  // n_mult is padded up to whole bytes: 305 counts as 312.
  assert.equal(runCheck('faest-signature-size', rowsTable([{ set: 'x', lambda: 128, tau: 11, ell: 960, topen: 102, nleafcom: 3, nmult: 305, sig: 4066 }])).meets, true);
  const pk = (variant, lambda, size) => runCheck('faest-public-key-size', rowsTable([{ set: 'x', variant, lambda, pk: size }])).meets;
  assert.equal(pk('FAEST', 192, 16 + 32), true);
  assert.equal(pk('FAEST-EM', 192, 24 + 24), true);
  assert.equal(pk('FAEST-EM', 256, 48), false);
  assert.throws(() => runCheck('faest-public-key-size', rowsTable([{ set: 'x', variant: 'AES', lambda: 128, pk: 32 }])), /variant/);
});
