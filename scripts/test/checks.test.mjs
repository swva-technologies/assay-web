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

test('LMS: the sizes of RFC 9858 Table 3 and the chain counts of the RFCs, and hand counts', async () => {
  const rowsTable = (rows) => ({ caption: 'x', columns: Object.keys(rows[0]).map((key) => ({ key, label: key })), rows });
  const lms = JSON.parse(await readFile(new URL('../../content/maps/lms.json', import.meta.url), 'utf8'));
  for (const id of ['lms-chain-count', 'lms-public-key-size', 'lms-signature-size', 'lms-two-level-signature-size']) {
    const r = runCheck(id, lms.parameters);
    assert.equal(r.meets, true, id);
    assert.equal(r.rows.length, 8, id);
  }
  // p for every LM-OTS type: RFC 8554 Table 1 (n = 32) and RFC 9858 Table 1 (n = 24).
  const count = (n, w, p) => runCheck('lms-chain-count', rowsTable([{ set: 'x', n, w, p }])).meets;
  for (const [n, ps] of [[32, { 1: 265, 2: 133, 4: 67, 8: 34 }], [24, { 1: 200, 2: 101, 4: 51, 8: 26 }]]) {
    for (const [w, p] of Object.entries(ps)) {
      assert.equal(count(n, Number(w), p), true, `n = ${n}, w = ${w}`);
      assert.equal(count(n, Number(w), p + 1), false);
    }
  }
  assert.throws(() => count(32, 3, 90), /w is 1, 2, 4 or 8/);
  // N32-H15-W4 by hand, in bytes: L − 1 and q; the LM-OTS type; C; 67 chain
  // values; the LMS type; 15 path nodes.
  const inBytes = (id) => Object.fromEntries(checkParts(id, lms.parameters)[0].parts.map((p) => [p.key, Number(p.bits) / 8]));
  assert.deepEqual(inBytes('lms-signature-size'), { numbers: 8, 'ots-type': 4, randomizer: 32, chains: 2144, 'tree-type': 4, path: 480 });
  assert.deepEqual(inBytes('lms-public-key-size'), { levels: 4, types: 8, identifier: 16, root: 32 });
  // Two levels: the top signature, the lower key of 24 + 32 bytes, and a
  // lower signature with ten path nodes.
  assert.deepEqual(inBytes('lms-two-level-signature-size'), { levels: 4, 'top-ots': 2184, 'top-path': 484, 'lower-key': 56, 'lower-ots': 2184, 'lower-path': 324 });
  assert.equal(runCheck('lms-signature-size', rowsTable([{ set: 'x', n: 32, p: 67, h: 15, sig: 2673 }])).meets, false);
});

test('SLH-DSA: Table 2 of FIPS 205, and hand counts', async () => {
  const slh = JSON.parse(await readFile(new URL('../../content/maps/slh-dsa.json', import.meta.url), 'utf8'));
  for (const id of ['slhdsa-public-key-size', 'slhdsa-secret-key-size', 'slhdsa-signature-size', 'slhdsa-digest-size']) {
    const r = runCheck(id, slh.parameters);
    assert.equal(r.meets, true, id);
    assert.equal(r.rows.length, 6, id);
  }
  // 128s by hand, in bytes: R; 14 trees of a secret and 12 nodes; an XMSS
  // signature of 35 chain values and 9 nodes; six more of them.
  const parts = Object.fromEntries(checkParts('slhdsa-signature-size', slh.parameters)[0].parts.map((p) => [p.key, Number(p.bits) / 8]));
  assert.deepEqual(parts, { randomizer: 16, fors: 14 * 13 * 16, 'bottom-layer': 44 * 16, 'upper-layers': 6 * 44 * 16 });
  // One byte off, or layers that do not divide the height, is caught.
  const change = (over) => ({ ...slh.parameters, rows: [{ ...slh.parameters.rows[0], ...over }] });
  assert.equal(runCheck('slhdsa-signature-size', change({ sig: 7857 })).meets, false);
  assert.equal(runCheck('slhdsa-digest-size', change({ m: 31 })).meets, false);
  assert.throws(() => runCheck('slhdsa-signature-size', change({ d: 8 })), /divide/);
});

test('UOV: Table 4 of the specification, and hand counts', async () => {
  const uov = JSON.parse(await readFile(new URL('../../content/maps/uov.json', import.meta.url), 'utf8'));
  for (const id of ['uov-public-key-size', 'uov-expanded-public-key-size', 'uov-expanded-secret-key-size', 'uov-signature-size']) {
    const r = runCheck(id, uov.parameters);
    assert.equal(r.meets, true, id);
    assert.equal(r.rows.length, 4, id);
  }
  const inBytes = (id, i) => Object.fromEntries(checkParts(id, uov.parameters)[i].parts.map((p) => [p.key, Number(p.bits) / 8]));
  // uov-Ip by hand, one byte per element: 45 formulas; 74 vinegar unknowns,
  // so P1 has 74 · 75 / 2 = 2775 entries, P2 has 74 · 45, P3 has 45 · 46 / 2.
  assert.deepEqual(inBytes('uov-public-key-size', 0), { seed: 16, p3: 45 * 1035 });
  assert.deepEqual(inBytes('uov-expanded-public-key-size', 0), { p1: 45 * 2775, p2: 45 * 3330, p3: 45 * 1035 });
  assert.deepEqual(inBytes('uov-expanded-secret-key-size', 0), { seed: 32, oil: 3330, p1: 45 * 2775, s: 45 * 3330 });
  assert.deepEqual(inBytes('uov-signature-size', 0), { vinegar: 74, oil: 45, salt: 16 });
  // uov-Is packs two elements to a byte.
  assert.deepEqual(inBytes('uov-signature-size', 1), { vinegar: 48, oil: 32, salt: 16 });
  const change = (over) => ({ ...uov.parameters, rows: [{ ...uov.parameters.rows[0], ...over }] });
  assert.equal(runCheck('uov-public-key-size', change({ cpk: 46592 })).meets, false);
  assert.equal(runCheck('uov-signature-size', change({ sig: 134 })).meets, false);
});

test('MAYO: Table 2.1 of the specification, hand counts and the constraints of §2.1.1', async () => {
  const mayo = JSON.parse(await readFile(new URL('../../content/maps/mayo.json', import.meta.url), 'utf8'));
  for (const id of ['mayo-public-key-size', 'mayo-signature-size', 'mayo-shape']) {
    const r = runCheck(id, mayo.parameters);
    assert.equal(r.meets, true, id);
    assert.equal(r.rows.length, 4, id);
  }
  const inBytes = (id, i) => Object.fromEntries(checkParts(id, mayo.parameters)[i].parts.map((p) => [p.key, Number(p.bits) / 8]));
  // MAYO_2 by hand: 64 formulas of 13 · 14 / 2 = 91 half-bytes; five points
  // of 86 half-bytes.
  assert.deepEqual(inBytes('mayo-public-key-size', 1), { seed: 16, p3: 64 * 91 / 2 });
  assert.deepEqual(inBytes('mayo-signature-size', 1), { points: 215, salt: 24 });
  const change = (over) => ({ ...mayo.parameters, rows: [{ ...mayo.parameters.rows[1], ...over }] });
  assert.equal(runCheck('mayo-public-key-size', change({ pk: 2929 })).meets, false);
  assert.equal(runCheck('mayo-signature-size', change({ sig: 240 })).meets, false);
  // Four points give 52 unknowns for 64 equations; 11 points need 66 matrices.
  assert.equal(runCheck('mayo-shape', change({ k: 4 })).meets, false);
  assert.equal(runCheck('mayo-shape', change({ k: 11 })).meets, false);
});
