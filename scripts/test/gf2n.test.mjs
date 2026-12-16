import test from 'node:test';
import assert from 'node:assert/strict';
import { clmul, clmulSteps, reduceSteps, mul, polynomial, AES } from '../../js/lib/gf2n.js';

/* F_{2^8} with the AES modulus: FIPS 197's worked examples, and the whole
   multiplication table against a slow reference written the other way
   (shift-and-add with reduction at every step, FIPS 197's xtime). */

const xtime = (a) => ((a << 1) ^ (a & 0x80 ? 0x11b : 0)) & 0xff;
function slowMul(a, b) {
  let r = 0;
  for (let p = a, i = 0; i < 8; i += 1, p = xtime(p)) if ((b >> i) & 1) r ^= p;
  return r;
}

test('FIPS 197: {57} · {83} = {c1} and {57} · {13} = {fe}', () => {
  assert.equal(clmul(0x57, 0x83), 0x2b79);
  assert.equal(mul(0x57, 0x83), 0xc1);
  assert.equal(mul(0x57, 0x13), 0xfe);
  assert.equal(xtime(0x57), 0xae);
});

test('the whole table agrees with the slow reference', () => {
  for (let a = 0; a < 256; a += 1) for (let b = 0; b < 256; b += 1) assert.equal(mul(a, b), slowMul(a, b), `${a} · ${b}`);
});

test('it is a field: commutative, and every nonzero element has an inverse', () => {
  for (let a = 1; a < 256; a += 1) {
    let inverses = 0;
    for (let b = 1; b < 256; b += 1) {
      assert.equal(mul(a, b), mul(b, a));
      if (mul(a, b) === 1) inverses += 1;
    }
    assert.equal(inverses, 1, `${a} has exactly one inverse`);
  }
});

test('the steps add up', () => {
  for (let a = 0; a < 256; a += 7) for (let b = 0; b < 256; b += 5) {
    const { product, rows } = clmulSteps(a, b);
    assert.equal(rows.reduce((x, r) => x ^ r.value, 0), product);
    const { steps, result } = reduceSteps(product);
    assert.ok(result < 256);
    for (const s of steps) assert.equal(s.next, s.lo ^ clmul(s.hi, AES.low));
    assert.ok(steps.length <= 2, 'a product of two bytes folds at most twice');
  }
});

test('polynomials are written highest power first', () => {
  assert.equal(polynomial(0x57), 'x^6 + x^4 + x^2 + x + 1');
  assert.equal(polynomial(0x11b), 'x^8 + x^4 + x^3 + x + 1');
  assert.equal(polynomial(0), '0');
});
