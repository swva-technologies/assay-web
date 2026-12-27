import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, within, termBits, meets, slackFor, parseQuantity, check } from '../../js/lib/security-level.js';
import { challengeCount } from '../../js/lib/challenge.js';

/* The check of Assay/SecurityLevel.lean on exact integers: Term.Within,
   Term.bits, Bound.Meets, and Category.bits. */

const T = (count, space) => ({ count: BigInt(count), space: BigInt(space) });

test('Category.bits: 128, 128, 192, 192, 256', () => {
  assert.deepEqual(CATEGORIES.map((c) => c.bits), [128, 128, 192, 192, 256]);
});

test('Term.Within: count · 2^λ ≤ space, at the boundary', () => {
  assert.ok(within(3, T(1, 8)));
  assert.ok(!within(3, T(1, 7)));
  assert.ok(within(3, T(3, 24)));
  assert.ok(!within(3, T(3, 23)));
  assert.ok(within(0, T(0, 0)));
});

test('Term.bits is ⌊log₂ (space / count)⌋ with natural division, and a term is within its bits', () => {
  assert.equal(termBits(T(1, 8)), 3);
  assert.equal(termBits(T(3, 23)), 2); // 23 / 3 = 7
  assert.equal(termBits(T(1, 2n ** 130n)), 130);
  assert.equal(termBits(T(0, 5)), null);
  for (const [c, s] of [[1, 1], [3, 1000], [7, 7], [5, 2n ** 64n + 1n]]) {
    const t = T(c, s);
    assert.ok(within(termBits(t), t));
    assert.ok(!within(termBits(t) + 1, t));
  }
});

test('Bound.Meets: at most 2^s terms, each within λ + s bits', () => {
  const t = T(1, 2n ** 129n);
  assert.ok(meets(128, 1, [t, t]));
  assert.ok(!meets(128, 0, [t, t]));
  assert.ok(!meets(128, 1, [t, t, t]));
  assert.ok(meets(127, 2, [t, t, t]));
  assert.ok(meets(128, 0, []));
  assert.deepEqual([0, 1, 2, 3, 4, 5, 8, 9].map(slackFor), [0, 0, 1, 2, 2, 3, 3, 4]);
});

test('check uses the smallest slack, which decides Meets for every slack', () => {
  const terms = [T(1, 2n ** 130n), T(3, 2n ** 131n), T(1, 2n ** 129n)];
  const r = check(128, terms);
  assert.equal(r.slack, 2);
  const any = [0, 1, 2, 3, 4, 5].some((s) => meets(128, s, terms));
  assert.equal(r.meets, any);
});

test('parseQuantity reads numbers, powers, binomials and products, and nothing else', () => {
  assert.equal(parseQuantity('12'), 12n);
  assert.equal(parseQuantity('2^10'), 1024n);
  assert.equal(parseQuantity('C(5, 2) * 3^2'), 90n);
  assert.equal(parseQuantity('2 · 3 × 4'), 24n);
  for (const bad of ['', '2^', 'C(5)', '1+1', 'x', '2**3', 'C(5,2', '(2)']) {
    assert.throws(() => parseQuantity(bad), RangeError, bad);
  }
});

test('a fixed-weight challenge term alone can be within its category’s bits', () => {
  for (const s of [{ set: '256/32', category: 1, t: 256, w: 32, n: 1 }, { set: '160/40/3', category: 1, t: 160, w: 40, n: 3 }]) {
    const bits = CATEGORIES[s.category - 1].bits;
    const t = { count: 1n, space: challengeCount(s.t, s.w, s.n) };
    assert.ok(check(bits, [t]).meets, s.set);
  }
});
