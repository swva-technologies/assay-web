/* Binary-field multiplication step by step, the way Assay's executable
   arithmetic does it (Assay/BinaryField/Basic.lean): a carry-less product,
   then reduction by folding the high part back down. Pure logic, no DOM;
   unit-tested in scripts/test/gf2n.test.mjs.

   An element of F_{2^bits} is a number below 2^bits whose bits are the
   coefficients of a polynomial over F_2 (bit i is the coefficient of x^i).
   The field is F_2[x] modulo x^bits + low; for AES, bits = 8 and
   low = 0x1b, the modulus x^8 + x^4 + x^3 + x + 1. Addition is XOR. */

export const AES = { bits: 8, low: 0x1b };

/** The carry-less product: the XOR of a shifted left by each set bit of b.
    Returns the product and the rows it XORs, for the figure. */
export function clmulSteps(a, b) {
  const rows = [];
  let product = 0;
  for (let i = 0; b >> i; i += 1) {
    if ((b >> i) & 1) {
      rows.push({ bit: i, value: a << i });
      product ^= a << i;
    }
  }
  return { product, rows };
}

export const clmul = (a, b) => clmulSteps(a, b).product;

/** Reduction, as Assay's reduce: while the value has bits at or above
    x^bits, replace hi · x^bits + lo by lo XOR hi · low, since
    x^bits = low in the field. Returns each step. */
export function reduceSteps(value, field = AES) {
  const steps = [];
  let v = value;
  while (v >> field.bits) {
    const hi = v >> field.bits;
    const lo = v & ((1 << field.bits) - 1);
    const fold = clmul(hi, field.low);
    steps.push({ value: v, hi, lo, fold, next: lo ^ fold });
    v = lo ^ fold;
  }
  return { result: v, steps };
}

export const mul = (a, b, field = AES) => reduceSteps(clmul(a, b), field).result;

/** A polynomial in x, written out: 0x57 → "x^6 + x^4 + x^2 + x + 1". */
export function polynomial(v) {
  if (v === 0) return '0';
  const terms = [];
  for (let i = 31; i >= 0; i -= 1) {
    if ((v >>> i) & 1) terms.push(i === 0 ? '1' : i === 1 ? 'x' : `x^${i}`);
  }
  return terms.join(' + ');
}

export const hex = (v, digits = 2) => v.toString(16).padStart(digits, '0');
export const binary = (v, digits) => v.toString(2).padStart(digits, '0');
