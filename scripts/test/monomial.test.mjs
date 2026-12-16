import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rref, act, allMaps, compose, inverse, identity, sameMatrix, applyToRow, G0,
  honestProver, cheatingProver, verify,
} from '../../js/lib/monomial.js';

/* The identification round of js/lib/monomial.js, checked exhaustively on
   small codes: completeness for every secret and every commitment nonce,
   special soundness for every pair of accepted answers, and the response
   to each challenge uniform over the group. These are the properties Assay
   proves for every group action (gaSigma_perfectlyComplete,
   gaSigma_speciallySound, gaSigma_perfectHVZK); here they test the toy's
   code, not the theorems. */

const SMALL = [rref([[1, 2, 3]]), rref([[1, 0, 3], [0, 1, 5]])];
// A deterministic randomInt: two provers given the same seed draw the same nonce.
const seeded = (seed) => { let x = seed; return (n) => { x = (x * 1103515245 + 12345) % 2 ** 31; return x % n; }; };

test('RREF is canonical: every generator matrix of a code gives the same form', () => {
  const g = [[1, 0, 2, 3], [0, 1, 4, 5]];
  for (let a = 1; a < 7; a += 1) for (let b = 0; b < 7; b += 1) for (let d = 1; d < 7; d += 1) {
    // rows (a·r0 + b·r1, d·r1) span the same code when a, d ≠ 0
    const m = [g[0].map((x, j) => a * x + b * g[1][j]), g[1].map((x) => d * x)];
    assert.deepEqual(rref(m), rref(g));
  }
});

test('monomial maps form a group, and act on codes', () => {
  const maps = allMaps(3);
  assert.equal(maps.length, 6 * 6 ** 3);
  const row = [1, 2, 3];
  for (const a of maps.slice(0, 200)) {
    assert.deepEqual(compose(a, inverse(a)), identity(3));
    for (const b of maps.slice(0, 50)) {
      assert.deepEqual(applyToRow(compose(a, b), row), applyToRow(b, applyToRow(a, row)));
      assert.ok(sameMatrix(act(compose(a, b), SMALL[1]), act(b, act(a, SMALL[1]))));
    }
  }
});

for (const g0 of SMALL) {
  const maps = allMaps(g0[0].length);
  test(`completeness: every secret, every nonce, both challenges (${g0.length} × ${g0[0].length})`, () => {
    for (const s of maps) {
      const g1 = act(s, g0);
      for (const h of maps) {
        const commitment = act(h, g0);
        assert.ok(verify(g1, commitment, 0, h, g0));
        assert.ok(verify(g1, commitment, 1, compose(inverse(s), h), g0));
      }
    }
  });
}

/** Special soundness on one secret: any two accepted answers to one
    commitment, one per challenge, give a map carrying G0 to G1. */
function soundness(g0, s) {
  const maps = allMaps(g0[0].length);
  const g1 = act(s, g0);
  const by = (g) => {
    const buckets = new Map();
    for (const r of maps) {
      const key = JSON.stringify(act(r, g));
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(r);
    }
    return buckets;
  };
  const answers0 = by(g0);
  const answers1 = by(g1);
  let pairs = 0;
  for (const [commitment, r0s] of answers0) {
    for (const r0 of r0s) for (const r1 of answers1.get(commitment) ?? []) {
      assert.ok(sameMatrix(act(compose(r0, inverse(r1)), g0), g1));
      pairs += 1;
    }
  }
  return pairs;
}

test('special soundness: every pair of accepted answers to one commitment yields a secret', () => {
  for (const g0 of SMALL) for (const s of allMaps(g0[0].length).filter((_, i) => i % 97 === 5)) assert.ok(soundness(g0, s) > 0);
  const maps = allMaps(4);
  for (const s of [maps[12345], maps[31000]]) assert.ok(soundness(G0, s) > 0);
});

test('zero knowledge: the response to each challenge is a uniform map', () => {
  for (const g0 of SMALL) {
    const maps = allMaps(g0[0].length);
    const key = (q) => `${q.perm}|${q.scale}`;
    for (const s of maps.filter((_, i) => i % 211 === 3)) {
      const responses = new Set(maps.map((h) => key(compose(inverse(s), h))));
      assert.equal(responses.size, maps.length, 'h ↦ s⁻¹h is a bijection of the group');
    }
  }
});

test('the provers of the figure: honest always passes, a cheater only on its bet', () => {
  const maps = allMaps(4);
  const s = maps.slice(777).find((q) => !sameMatrix(act(q, G0), G0));
  const g1 = act(s, G0);
  for (let seed = 1; seed <= 300; seed += 1) {
    for (const c of [0, 1]) {
      const p = honestProver(s, seeded(seed));
      assert.ok(verify(g1, p.commitment, c, p.respond(c)));
      for (const bet of [0, 1]) {
        const cheat = cheatingProver(g1, bet, seeded(seed));
        assert.equal(verify(g1, cheat.commitment, c, cheat.respond(c)), c === bet);
      }
    }
  }
});

test('the figure’s code: 31,104 maps, a stabiliser of 48, an orbit of 648 codes', () => {
  const maps = allMaps(4);
  assert.equal(maps.length, 24 * 6 ** 4);
  assert.equal(maps.filter((q) => sameMatrix(act(q, G0), G0)).length, 48);
  assert.equal(new Set(maps.map((q) => JSON.stringify(act(q, G0)))).size, 648);
});
