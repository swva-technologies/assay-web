/* Fixed-weight challenges: counting them exactly, and an illustrative
   hash-to-challenge expansion. Pure logic, no DOM; unit-tested in
   scripts/test/challenge.test.mjs.

   A fixed-weight challenge is a vector in {0, …, n}^t with exactly w nonzero
   entries: w of the t rounds are opened, each against one of n public keys.
   There are C(t, w) · n^w of them, the count Assay proves for its type of
   such challenges (Assay.SparseChallenge.card). The expansion below is this
   site's own illustration of hashing to such a vector; every scheme fixes
   its own, and this one is not any scheme's. */

import { shake128, sha3_256 } from './keccak.js?v=91bacdae7643';

/** LESS's parameter sets (n = s − 1 keys to open against) and their NIST
    categories; the unit tests hold this list to content/maps/less.json. */
export const LESS_SETS = [
  { set: 'LESS-252-192', category: 1, t: 192, w: 36, n: 1 },
  { set: 'LESS-252-68', category: 1, t: 68, w: 42, n: 3 },
  { set: 'LESS-252-45', category: 1, t: 45, w: 34, n: 7 },
  { set: 'LESS-400-220', category: 3, t: 220, w: 68, n: 1 },
  { set: 'LESS-400-102', category: 3, t: 102, w: 61, n: 3 },
  { set: 'LESS-548-345', category: 5, t: 345, w: 75, n: 1 },
  { set: 'LESS-548-137', category: 5, t: 137, w: 79, n: 3 },
];

/** C(n, k) exactly. */
export function binomial(n, k) {
  if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0) throw new RangeError('binomial needs integers, n ≥ 0');
  if (k < 0 || k > n) return 0n;
  const m = Math.min(k, n - k);
  let r = 1n;
  for (let i = 1; i <= m; i += 1) r = (r * BigInt(n - m + i)) / BigInt(i);
  return r;
}

/** The number of challenges of weight w in t rounds against n keys:
    C(t, w) · n^w. */
export function challengeCount(t, w, n) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('n must be a positive integer');
  return binomial(t, w) * BigInt(n) ** BigInt(w);
}

/** log₂ of a positive BigInt, to about 15 significant digits. */
export function log2Big(x) {
  if (typeof x !== 'bigint' || x <= 0n) throw new RangeError('log2Big needs a positive BigInt');
  const bits = x.toString(2).length;
  const shift = Math.max(0, bits - 53);
  return Math.log2(Number(x >> BigInt(shift))) + shift;
}

/** A reader of the SHAKE-128 stream of `seed`, one byte at a time. SHAKE's
    output for a longer length extends the shorter one, so the stream is
    squeezed again, longer, when it runs out. */
function byteStream(seed) {
  let buffer = shake128(seed, 256);
  let i = 0;
  return () => {
    if (i === buffer.length) buffer = shake128(seed, buffer.length * 2);
    const b = buffer[i];
    i += 1;
    return b;
  };
}

/** Expand a digest to a challenge of weight w: draw distinct positions below
    t from two bytes at a time, then a key 1..n for each from one byte, both
    by rejection so every draw is uniform. Returns the vector, 0 for a round
    that is not opened. */
export function expandChallenge(digest, t, w, n) {
  if (!Number.isInteger(t) || t < 1 || t > 65536) throw new RangeError('t must be in 1..65536');
  if (!Number.isInteger(w) || w < 0 || w > t) throw new RangeError('w must be in 0..t');
  if (!Number.isInteger(n) || n < 1 || n > 255) throw new RangeError('n must be in 1..255');
  const next = byteStream(digest);
  const vector = new Array(t).fill(0);
  const positionLimit = Math.floor(65536 / t) * t;
  const keyLimit = Math.floor(256 / n) * n;
  for (let opened = 0; opened < w; ) {
    const u = (next() << 8) | next();
    if (u >= positionLimit || vector[u % t] !== 0) continue;
    let b = next();
    while (b >= keyLimit) b = next();
    vector[u % t] = 1 + (b % n);
    opened += 1;
  }
  return vector;
}

/** The digest the figure hashes: SHA3-256 of the commitments, then the
    message, as in the shape of a Fiat–Shamir signature. */
export function digestOf(commitments, message) {
  const c = new TextEncoder().encode(commitments);
  const m = typeof message === 'string' ? new TextEncoder().encode(message) : message;
  const all = new Uint8Array(c.length + m.length);
  all.set(c);
  all.set(m, c.length);
  return sha3_256(all);
}

/** `bytes` with bit `k` flipped (bit 0 is the low bit of the first byte). */
export function flipBit(bytes, k) {
  if (!Number.isInteger(k) || k < 0 || k >= 8 * bytes.length) throw new RangeError('bit outside the message');
  const out = Uint8Array.from(bytes);
  out[k >> 3] ^= 1 << (k & 7);
  return out;
}
