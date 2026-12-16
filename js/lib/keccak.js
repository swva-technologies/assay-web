/* SHA-3 and SHAKE (FIPS 202), in plain JavaScript for the figures that hash
   in the browser: Web Crypto has no SHA-3. Written for clarity, not speed:
   lanes are BigInts. Unit-tested against Node's own implementation in
   scripts/test/keccak.test.mjs. No DOM. */

const MASK = (1n << 64n) - 1n;
const ROUND_CONSTANTS = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
// Rotation offsets r[x + 5y] (FIPS 202, Table 2).
const ROTATIONS = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];

const rotl = (v, n) => (n === 0 ? v : ((v << BigInt(n)) | (v >> BigInt(64 - n))) & MASK);

/** Keccak-f[1600] on 25 lanes, A[x + 5y], in place. */
export function keccakF(A) {
  const C = new Array(5);
  const B = new Array(25);
  for (const rc of ROUND_CONSTANTS) {
    for (let x = 0; x < 5; x += 1) C[x] = A[x] ^ A[x + 5] ^ A[x + 10] ^ A[x + 15] ^ A[x + 20];
    for (let x = 0; x < 5; x += 1) {
      const D = C[(x + 4) % 5] ^ rotl(C[(x + 1) % 5], 1);
      for (let y = 0; y < 25; y += 5) A[x + y] ^= D;
    }
    // ρ and π: B[y, 2x + 3y] = rot(A[x, y], r[x, y]).
    for (let x = 0; x < 5; x += 1) {
      for (let y = 0; y < 5; y += 1) B[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(A[x + 5 * y], ROTATIONS[x + 5 * y]);
    }
    for (let y = 0; y < 25; y += 5) {
      for (let x = 0; x < 5; x += 1) A[x + y] = B[x + y] ^ (~B[(x + 1) % 5 + y] & MASK & B[(x + 2) % 5 + y]);
    }
    A[0] ^= rc;
  }
  return A;
}

/** The sponge: absorb `input` at `rate` bytes per block with the domain
    suffix `suffix` (0x06 for SHA-3, 0x1f for SHAKE), squeeze `outLength`. */
function sponge(rate, suffix, input, outLength) {
  const A = new Array(25).fill(0n);
  const padded = new Uint8Array(Math.floor(input.length / rate) * rate + rate);
  padded.set(input);
  padded[input.length] ^= suffix;
  padded[padded.length - 1] ^= 0x80;
  for (let off = 0; off < padded.length; off += rate) {
    for (let i = 0; i < rate / 8; i += 1) {
      let lane = 0n;
      for (let b = 7; b >= 0; b -= 1) lane = (lane << 8n) | BigInt(padded[off + 8 * i + b]);
      A[i] ^= lane;
    }
    keccakF(A);
  }
  const out = new Uint8Array(outLength);
  for (let off = 0; ; ) {
    for (let i = 0; i < rate && off < outLength; i += 1, off += 1) {
      out[off] = Number((A[i >> 3] >> BigInt(8 * (i & 7))) & 0xffn);
    }
    if (off >= outLength) return out;
    keccakF(A);
  }
}

const bytes = (input) => (typeof input === 'string' ? new TextEncoder().encode(input) : input);

export const sha3_256 = (input) => sponge(136, 0x06, bytes(input), 32);
export const shake128 = (input, outLength) => sponge(168, 0x1f, bytes(input), outLength);
export const shake256 = (input, outLength) => sponge(136, 0x1f, bytes(input), outLength);

export const toHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
