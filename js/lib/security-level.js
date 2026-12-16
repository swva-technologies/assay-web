/* The security-level check of Assay/SecurityLevel.lean, on exact integers:
   a bound is a list of terms count / space, a term is within λ bits when
   count · 2^λ ≤ space (Term.Within), and a bound meets λ bits with slack s
   when it has at most 2^s terms, each within λ + s bits (Bound.Meets); then
   its sum is at most 2^-λ (Bound.value_le_of_meets). Pure logic, no DOM;
   unit-tested in scripts/test/security-level.test.mjs. */

import { binomial } from './challenge.js?v=11f6c824e7d4';

/** The NIST categories and the classical cost of their reference attacks, in
    bits (Assay.Category.bits). */
export const CATEGORIES = [
  { category: 1, bits: 128, attack: 'key search on AES-128' },
  { category: 2, bits: 128, attack: 'a collision on SHA-256' },
  { category: 3, bits: 192, attack: 'key search on AES-192' },
  { category: 4, bits: 192, attack: 'a collision on SHA-384' },
  { category: 5, bits: 256, attack: 'key search on AES-256' },
];

/** Term.Within λ t: count · 2^λ ≤ space. */
export const within = (level, t) => t.count * 2n ** BigInt(level) <= t.space;

/** ⌊log₂ n⌋ for n ≥ 1 (Nat.log 2), and 0 for 0 as Lean's Nat.log gives. */
const log2Floor = (n) => (n < 1n ? 0 : n.toString(2).length - 1);

/** Term.bits: ⌊log₂ (space / count)⌋, with natural-number division. A zero
    count has no bits (Lean's division by zero gives 0); the caller says so. */
export const termBits = (t) => (t.count === 0n ? null : log2Floor(t.space / t.count));

/** Bound.Meets λ s: at most 2^s terms, each within λ + s bits. */
export function meets(level, s, terms) {
  return BigInt(terms.length) <= 2n ** BigInt(s) && terms.every((t) => within(level + s, t));
}

/** The smallest slack with at most 2^s terms: ⌈log₂ (number of terms)⌉. A
    larger slack only asks more of each term, so this one decides the check. */
export const slackFor = (n) => (n <= 1 ? 0 : (n - 1).toString(2).length);

/** Read an exact natural number written as a product of factors: a number,
    a power a^b, or a binomial coefficient C(n, k). Returns a BigInt, or
    throws a RangeError naming what it could not read. No evaluation of page
    text: this is a small parser over digits and four symbols. */
export function parseQuantity(text) {
  const src = String(text).replace(/\s+/g, '').replace(/[·×]/g, '*');
  if (src === '') throw new RangeError('empty');
  let i = 0;
  const number = () => {
    const m = /^\d{1,400}/.exec(src.slice(i));
    if (!m) throw new RangeError(`a number was expected at “${src.slice(i) || 'the end'}”`);
    i += m[0].length;
    return BigInt(m[0]);
  };
  const factor = () => {
    if (src.startsWith('C(', i)) {
      i += 2;
      const n = number();
      if (src[i] !== ',') throw new RangeError('C(n, k) needs a comma');
      i += 1;
      const k = number();
      if (src[i] !== ')') throw new RangeError('C(n, k) needs a closing parenthesis');
      i += 1;
      if (n > 100000n) throw new RangeError('C(n, k) is limited to n ≤ 100000 here');
      return binomial(Number(n), Number(k));
    }
    const base = number();
    if (src[i] !== '^') return base;
    i += 1;
    const exp = number();
    if (exp > 100000n) throw new RangeError('exponents are limited to 100000 here');
    return base ** exp;
  };
  let value = factor();
  while (src[i] === '*') {
    i += 1;
    value *= factor();
  }
  if (i !== src.length) throw new RangeError(`could not read “${src.slice(i)}”`);
  return value;
}

/** The whole check of a bound against a category, term by term. */
export function check(level, terms) {
  const s = slackFor(terms.length);
  return {
    level,
    slack: s,
    lengthOk: BigInt(terms.length) <= 2n ** BigInt(s),
    rows: terms.map((t) => ({ ...t, bits: termBits(t), within: within(level + s, t) })),
    meets: meets(level, s, terms),
  };
}
