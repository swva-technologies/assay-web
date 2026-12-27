import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runCheck, checkParts, CHECKS } from '../../scripts/lib/checks.mjs';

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

test('FAEST sizes: the parts a signature and a public key are made of', async () => {
  const faest = JSON.parse(await readFile(new URL('../../content/maps/faest.json', import.meta.url), 'utf8'));
  // Every set: the parts are whole bytes and add up to the table's size.
  for (const [id, column] of [['faest-signature-size', 'sig'], ['faest-public-key-size', 'pk']]) {
    const sets = checkParts(id, faest.parameters);
    assert.equal(sets.length, 12);
    sets.forEach((s, i) => {
      assert.ok(s.parts.every((p) => p.bits > 0n && p.bits % 8n === 0n), `${s.set}: whole bytes`);
      assert.equal(Number(s.parts.reduce((n, p) => n + p.bits, 0n)) / 8, faest.parameters.rows[i][column], `${s.set}: ${column}`);
    });
  }
  // FAEST-128s by hand, in bytes, in the order §8.2 lists the fields:
  // τ − 1 = 10 corrections of ℓ = 960 bits; 10 rows of 312 gate-correction
  // bits; ũ, four field elements; d, ℓ bits; six proof elements; the opening,
  // T_open = 102 nodes and 11 leaf commitments of 3λ bits; chall3; iv; ctr.
  const bytes = Object.fromEntries(checkParts('faest-signature-size', faest.parameters)[0].parts.map((p) => [p.key, Number(p.bits) / 8]));
  assert.deepEqual(bytes, { corrections: 1200, 'gate-corrections': 390, 'vole-check': 64, witness: 120, proof: 96, opening: 2160, challenge: 16, iv: 16, counter: 4 });
  // The public key is x then y: one block and β blocks for FAEST, λ bits each for FAEST-EM.
  const pk = Object.fromEntries(checkParts('faest-public-key-size', faest.parameters).map((s) => [s.set, s.parts.map((p) => Number(p.bits) / 8)]));
  assert.deepEqual(pk['FAEST-128s'], [16, 16]);
  assert.deepEqual(pk['FAEST-256f'], [16, 32]);
  assert.deepEqual(pk['FAEST-EM-256s'], [32, 32]);
  assert.throws(() => checkParts('sdith-soundness', faest.parameters), /does not say what its size is made of/);
});

test('SDitH: Tables 4 and 5 of the specification, and hand counts', async () => {
  const rowsTable = (rows) => ({ caption: 'x', columns: Object.keys(rows[0]).map((key) => ({ key, label: key })), rows });
  const sdith = JSON.parse(await readFile(new URL('../../content/maps/sdith.json', import.meta.url), 'utf8'));
  for (const id of ['sdith-public-key-size', 'sdith-secret-key-size', 'sdith-signature-size', 'sdith-soundness', 'sdith-consistency']) {
    const r = runCheck(id, sdith.parameters);
    assert.equal(r.meets, true, id);
    assert.equal(r.rows.length, 12, id);
  }
  // SDitH3-L1-gf2-short, term by term (§4.2): w = 56 and μ = (4,4,4,3) give
  // |wit| = 56 · 11 = 616 bits; salt and h_piop, aux, α′_plain, Δ_wit,
  // (α_2, …, α_4), pdecom.
  const bits = 3 * 128 + 10 * (616 + 3 * 128 + 144) + 144 + 616 + 3 * 128 + 128 * 109 + 11 * 256 + 32;
  assert.equal(bits, 29768);
  const sig = (size, mu = '4,4,4,3') => runCheck('sdith-signature-size', rowsTable([{ set: 'x', lambda: 128, tau: 11, w: 56, mu, b: 16, topen: 109, sig: size }])).meets;
  assert.equal(sig(bits / 8), true);
  assert.equal(sig(bits / 8 + 1), false);
  assert.throws(() => sig(3721, '4,1'), /μ/);
  // Keys: (128 + 432) / 8 = 70 bytes; ⌈(128 + 432 + 616) / 8⌉ = 147.
  assert.equal(runCheck('sdith-public-key-size', rowsTable([{ set: 'x', lambda: 128, codim: 432, pk: 70 }])).meets, true);
  assert.equal(runCheck('sdith-secret-key-size', rowsTable([{ set: 'x', lambda: 128, codim: 432, w: 56, mu: '4,4,4,3', sk: 147 }])).meets, true);
  // L3: 73 · 12 = 876 witness bits, so 1660 bits round up to 208 bytes.
  assert.equal(runCheck('sdith-secret-key-size', rowsTable([{ set: 'x', lambda: 192, codim: 592, w: 73, mu: '4,4,4,4', sk: 208 }])).meets, true);
  // The parts each size is the sum of, in the order the fields are encoded.
  for (const [id, column] of [['sdith-public-key-size', 'pk'], ['sdith-secret-key-size', 'sk'], ['sdith-signature-size', 'sig']]) {
    const sets = checkParts(id, sdith.parameters);
    assert.equal(sets.length, 12);
    sets.forEach((s, i) => {
      assert.ok(s.parts.every((p) => p.bits > 0n && p.bits % 8n === 0n), `${s.set}: whole bytes`);
      assert.equal(Number(s.parts.reduce((n, p) => n + p.bits, 0n)) / 8, sdith.parameters.rows[i][column], `${s.set}: ${column}`);
    });
  }
  const inBytes = (id, i = 0) => Object.fromEntries(checkParts(id, sdith.parameters)[i].parts.map((p) => [p.key, Number(p.bits) / 8]));
  // SDitH3-L1-gf2-short by hand, in bytes (§4.2 and Algorithms 3, 8, 10, 11):
  // salt λ; h_piop 2λ; 10 corrections of 616 + 384 + 144 bits; α′_plain of
  // λ + B = 144 bits; Δ_wit of 616 bits; the 32-bit counter; T_open = 109
  // nodes of λ bits; 11 leaf commitments of 2λ bits; α_2, α_3, α_4.
  assert.deepEqual(inBytes('sdith-signature-size'), { salt: 16, hash: 32, corrections: 1430, consistency: 18, witness: 77, counter: 4, nodes: 1744, commitments: 352, coefficients: 48 });
  assert.deepEqual(inBytes('sdith-public-key-size'), { seed: 16, syndrome: 54 });
  assert.deepEqual(inBytes('sdith-secret-key-size'), { seed: 16, syndrome: 54, witness: 77 });
  // L3: the witness is 876 bits; its part is 110 bytes, four of whose bits pad the key.
  assert.equal(sdith.parameters.rows[2].set, 'SDitH3-L3-gf2-short');
  assert.deepEqual(inBytes('sdith-secret-key-size', 2), { seed: 24, syndrome: 74, witness: 110 });
  // Soundness: 11 · 11 − log2 4 + 9 = 128 exactly; one grinding bit less misses.
  const snd = (wpow) => runCheck('sdith-soundness', rowsTable([{ set: 'x', lambda: 128, tau: 11, kappa: 11, wpow, mu: '4,4,4,3' }])).meets;
  assert.equal(snd(9), true);
  assert.equal(snd(8), false);
  // Consistency: C(36, 2) = 630 ≤ 2^16, but not ≤ 2^9.
  const cons = (b) => runCheck('sdith-consistency', rowsTable([{ set: 'x', tau: 36, b }])).meets;
  assert.equal(cons(16), true);
  assert.equal(cons(9), false);
});
