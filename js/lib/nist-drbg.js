/* The NIST harness's generator of random bytes: AES-256 in counter mode, the
   CTR_DRBG of NIST SP 800-90A without a derivation function, as the rng.c
   that ships with every submission's PQCgenKAT_sign.c implements it. Assay
   models the same generator (VCVio.Algorithms.NistDrbg) and replays the
   harness's draws with it (Assay.Kat.Harness.draws). Pure logic, no DOM;
   unit-tested in scripts/test/nist-drbg.test.mjs against the seed and
   message of test 0, which every NIST signature .rsp file shares. */

import { expandKey, encryptBlock } from './aes.js?v=58ac84f4b825';

/** The state: a 32-byte key and a 16-byte counter V. */
function increment(v) {
  // V + 1, big-endian, modulo 2^128.
  for (let j = 15; j >= 0; j -= 1) {
    v[j] = (v[j] + 1) & 0xff;
    if (v[j] !== 0) break;
  }
}

/* CTR_DRBG_Update: three counter blocks, XORed with the provided data if
   any, become the new key and counter. */
function update(state, provided) {
  const temp = new Uint8Array(48);
  const keys = expandKey(state.key);
  for (let i = 0; i < 3; i += 1) {
    increment(state.v);
    temp.set(encryptBlock(keys, state.v), 16 * i);
  }
  if (provided) for (let i = 0; i < 48; i += 1) temp[i] ^= provided[i];
  return { key: temp.slice(0, 32), v: temp.slice(32, 48) };
}

/** randombytes_init(entropy, NULL, 256): key and counter zero, then one
    update with the 48 bytes of entropy. */
export function init(entropy) {
  if (!(entropy instanceof Uint8Array) || entropy.length !== 48) throw new RangeError('the generator is seeded with 48 bytes');
  return update({ key: new Uint8Array(32), v: new Uint8Array(16) }, entropy);
}

/** randombytes(n): n bytes of counter-mode output, then an update with no
    data. Returns the bytes and the next state; the state passed in is not
    changed. */
export function randomBytes(state, n) {
  const s = { key: state.key, v: Uint8Array.from(state.v) };
  const keys = expandKey(s.key);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i += 16) {
    increment(s.v);
    const block = encryptBlock(keys, s.v);
    out.set(block.subarray(0, Math.min(16, n - i)), i);
  }
  return { bytes: out, state: update(s, null) };
}

/** The harness's own seed: the bytes 0, 1, …, 47 (Assay.Kat.Harness.harnessSeed). */
export const HARNESS_SEED = Uint8Array.from({ length: 48 }, (_, i) => i);

/** The message length of test i: 33 (i + 1) bytes (Assay.Kat.Harness.messageLength). */
export const messageLength = (i) => 33 * (i + 1);

/** The harness's draws for tests 0 … n − 1: a 48-byte seed, then a message,
    from one generator seeded with HARNESS_SEED (Assay.Kat.Harness.draws). */
export function draws(n) {
  let s = init(HARNESS_SEED);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const seed = randomBytes(s, 48);
    const msg = randomBytes(seed.state, messageLength(i));
    s = msg.state;
    out.push({ seed: seed.bytes, msg: msg.bytes });
  }
  return out;
}

/** Bytes as upper-case hexadecimal, as the .rsp files write them. */
export const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
