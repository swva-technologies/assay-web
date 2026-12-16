/* Assay's toy signature scheme, the one its harness self-test runs the
   known-answer-test runner on (scripts/KatSelfTest.lean, `toy`), so that a
   whole .rsp record can be shown with every field real. Insecure by design:
   it exists to exercise the runner, and so does this copy. Pure logic, no
   DOM; unit-tested in scripts/test/nist-drbg.test.mjs. */

import { init, randomBytes, draws } from './nist-drbg.js?v=9a07c68d0c66';

export const NAME = 'TOY';
export const PUBLIC_KEY_BYTES = 8;
export const SECRET_KEY_BYTES = 8;
export const SIGNATURE_BYTES = 16;

/** The message digest: the byte sum plus the length, modulo 256. */
export const digest = (msg) => msg.reduce((a, b) => (a + b) & 0xff, msg.length & 0xff);

/** The tag over a nonce r: r_j ⊕ sk_j ⊕ digest(msg) for j < 8. */
export function tag(sk, r, msg) {
  const d = digest(msg);
  return Uint8Array.from({ length: 8 }, (_, j) => r[j] ^ sk[j] ^ d);
}

/** Key generation from the stream seeded with the test's seed: an 8-byte
    secret key drawn first, its byte reversal as the public key. */
export function keygen(state) {
  const { bytes: sk, state: next } = randomBytes(state, 8);
  return { pk: Uint8Array.from(sk).reverse(), sk, state: next };
}

/** Signing continues the same stream: an 8-byte nonce, then the tag. */
export function sign(sk, msg, state) {
  const { bytes: r } = randomBytes(state, 8);
  const sig = new Uint8Array(16);
  sig.set(r);
  sig.set(tag(sk, r, msg), 8);
  return sig;
}

/** Verification recomputes the tag from the public key reversed back. */
export function verify(pk, msg, sig) {
  if (sig.length !== 16 || pk.length !== 8) return false;
  const expected = tag(Uint8Array.from(pk).reverse(), sig.subarray(0, 8), msg);
  return expected.every((b, j) => b === sig[8 + j]);
}

/** Test i of the toy's .rsp file, as the self-test writes it (toyTests):
    the harness's seed and message, then keys and the signed message from a
    generator reseeded with the test's seed. */
export function record(i, all = draws(i + 1)) {
  const { seed, msg } = all[i];
  const { pk, sk, state } = keygen(init(seed));
  const sig = sign(sk, msg, state);
  const sm = new Uint8Array(msg.length + sig.length);
  sm.set(msg);
  sm.set(sig, msg.length);
  return { count: i, seed, mlen: msg.length, msg, pk, sk, smlen: sm.length, sm, sig };
}
