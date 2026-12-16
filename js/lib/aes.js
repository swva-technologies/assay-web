/* AES-256 encryption of one block (FIPS 197), the cipher behind the NIST
   harness's random bytes. Pure logic, no DOM; unit-tested against FIPS 197's
   example vector in scripts/test/nist-drbg.test.mjs. Only encryption: the
   generator never decrypts. Not constant-time, and not meant to be: it
   reproduces public test data in a browser. */

import { mul } from './gf2n.js?v=b2e3cff1128e';

/* The S-box from its definition (FIPS 197 §5.1.1): the inverse in F_2^8,
   then the affine map. Built once, from the field arithmetic the site
   already checks against FIPS 197. */
const SBOX = (() => {
  const inv = new Uint8Array(256);
  for (let a = 1; a < 256; a += 1) {
    for (let b = 1; b < 256; b += 1) {
      if (mul(a, b) === 1) { inv[a] = b; break; }
    }
  }
  const rot = (x, k) => ((x << k) | (x >> (8 - k))) & 0xff;
  const box = new Uint8Array(256);
  for (let a = 0; a < 256; a += 1) {
    const b = inv[a];
    box[a] = b ^ rot(b, 1) ^ rot(b, 2) ^ rot(b, 3) ^ rot(b, 4) ^ 0x63;
  }
  return box;
})();

/* Multiplication by {02} and {03}, tabulated once for MixColumns. */
const MUL2 = Uint8Array.from({ length: 256 }, (_, a) => mul(a, 2));
const MUL3 = Uint8Array.from({ length: 256 }, (_, a) => mul(a, 3));

/** The round keys of a 32-byte key: 15 round keys of 16 bytes (FIPS 197 §5.2). */
export function expandKey(key) {
  if (!(key instanceof Uint8Array) || key.length !== 32) throw new RangeError('AES-256 needs a 32-byte key');
  const w = new Uint8Array(240);
  w.set(key);
  let rcon = 1;
  for (let i = 32; i < 240; i += 4) {
    let t = [w[i - 4], w[i - 3], w[i - 2], w[i - 1]];
    if (i % 32 === 0) {
      t = [SBOX[t[1]] ^ rcon, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]];
      rcon = mul(rcon, 2);
    } else if (i % 32 === 16) {
      t = t.map((x) => SBOX[x]);
    }
    for (let j = 0; j < 4; j += 1) w[i + j] = w[i + j - 32] ^ t[j];
  }
  return w;
}

/** Encrypt one 16-byte block with expanded round keys. */
export function encryptBlock(roundKeys, block) {
  if (block.length !== 16) throw new RangeError('AES works on 16-byte blocks');
  let s = Uint8Array.from(block);
  const addRoundKey = (r) => { for (let i = 0; i < 16; i += 1) s[i] ^= roundKeys[16 * r + i]; };
  addRoundKey(0);
  for (let r = 1; r <= 14; r += 1) {
    // SubBytes and ShiftRows: column c of row j comes from column c + j.
    const t = new Uint8Array(16);
    for (let c = 0; c < 4; c += 1) {
      for (let j = 0; j < 4; j += 1) t[4 * c + j] = SBOX[s[4 * ((c + j) % 4) + j]];
    }
    if (r < 14) {
      // MixColumns: each column times the fixed polynomial {03}x³ + {01}x² + {01}x + {02}.
      for (let c = 0; c < 4; c += 1) {
        const [a0, a1, a2, a3] = t.subarray(4 * c, 4 * c + 4);
        t[4 * c] = MUL2[a0] ^ MUL3[a1] ^ a2 ^ a3;
        t[4 * c + 1] = a0 ^ MUL2[a1] ^ MUL3[a2] ^ a3;
        t[4 * c + 2] = a0 ^ a1 ^ MUL2[a2] ^ MUL3[a3];
        t[4 * c + 3] = MUL3[a0] ^ a1 ^ a2 ^ MUL2[a3];
      }
    }
    s = t;
    addRoundKey(r);
  }
  return s;
}
