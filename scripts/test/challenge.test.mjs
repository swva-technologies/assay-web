import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { binomial, challengeCount, log2Big, expandChallenge, digestOf, flipBit } from '../../js/lib/challenge.js';
import { LESS_SETS } from '../../js/lib/challenge.js';

/* Counting fixed-weight challenges, checked against enumeration: the count
   Assay proves (SparseChallenge.card, C(t, w) · n^w) is the number of
   vectors in {0, …, n}^t with exactly w nonzero entries. */

test('C(t, w) · n^w counts the vectors of weight w, by enumeration', () => {
  for (let t = 0; t <= 6; t += 1) for (let n = 1; n <= 3; n += 1) {
    const counts = new Array(t + 1).fill(0);
    for (let v = 0; v < (n + 1) ** t; v += 1) {
      let w = 0;
      for (let i = 0, x = v; i < t; i += 1, x = Math.floor(x / (n + 1))) if (x % (n + 1) !== 0) w += 1;
      counts[w] += 1;
    }
    for (let w = 0; w <= t; w += 1) assert.equal(challengeCount(t, w, n), BigInt(counts[w]), `t=${t} w=${w} n=${n}`);
  }
});

test('binomials and logarithms', () => {
  assert.equal(binomial(52, 5), 2598960n);
  assert.equal(binomial(100, 50), 100891344545564193334812497256n);
  assert.equal(binomial(5, 7), 0n);
  for (let n = 0; n <= 30; n += 1) {
    let row = 0n;
    for (let k = 0; k <= n; k += 1) row += binomial(n, k);
    assert.equal(row, 2n ** BigInt(n));
  }
  assert.equal(log2Big(1n), 0);
  assert.equal(log2Big(2n ** 200n), 200);
  assert.ok(Math.abs(log2Big(3n ** 100n) - 100 * Math.log2(3)) < 1e-9);
});

test('the LESS presets are the map’s parameter sets, and their counts its column', async () => {
  const less = JSON.parse(await readFile(new URL('../../content/maps/less.json', import.meta.url), 'utf8'));
  assert.deepEqual(LESS_SETS, less.parameters.rows.map((r) => ({ set: r.set, category: r.category, t: r.t, w: r.w, n: r.s - 1 })));
  for (const r of less.parameters.rows) assert.equal(log2Big(challengeCount(r.t, r.w, r.s - 1)).toFixed(2), r.challengeBits, r.set);
});

test('the expansion gives weight exactly w, keys in 1..n, deterministically', () => {
  for (const [t, w, n] of [[8, 3, 1], [45, 34, 7], [192, 36, 1], [5, 5, 3], [16, 0, 2]]) {
    for (let k = 0; k < 20; k += 1) {
      const d = digestOf('commitments', `message ${k}`);
      const v = expandChallenge(d, t, w, n);
      assert.equal(v.length, t);
      assert.equal(v.filter((x) => x !== 0).length, w);
      assert.ok(v.every((x) => x >= 0 && x <= n));
      assert.deepEqual(expandChallenge(d, t, w, n), v);
    }
  }
});

test('flipping one bit of the message changes the digest and, here, the challenge', () => {
  const m = new TextEncoder().encode('Pay Bob 10 coins');
  for (let k = 0; k < 8 * m.length; k += 1) {
    const flipped = flipBit(m, k);
    assert.equal([...flipped].reduce((s, b, i) => s + ((b ^ m[i]).toString(2).split('1').length - 1), 0), 1);
    assert.notDeepEqual(digestOf('c', flipped), digestOf('c', m));
    assert.notDeepEqual(expandChallenge(digestOf('c', flipped), 32, 8, 3), expandChallenge(digestOf('c', m), 32, 8, 3));
  }
  assert.throws(() => flipBit(m, 8 * m.length));
});
