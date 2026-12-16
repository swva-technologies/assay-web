import test from 'node:test';
import assert from 'node:assert/strict';
import { expandKey, encryptBlock } from '../../js/lib/aes.js';
import { init, randomBytes, draws, messageLength, toHex, HARNESS_SEED } from '../../js/lib/nist-drbg.js';
import { record, verify, keygen, digest, PUBLIC_KEY_BYTES, SECRET_KEY_BYTES, SIGNATURE_BYTES } from '../../js/lib/toy-scheme.js';

/* AES-256 against FIPS 197, the NIST harness's generator against test 0 of
   every NIST signature .rsp file (the values Assay's own self-test checks,
   scripts/KatSelfTest.lean harnessDraws), and the toy scheme against its
   definition in that self-test. */

const bytes = (hex) => Uint8Array.from(hex.match(/../g), (b) => Number.parseInt(b, 16));

test('FIPS 197 appendix C.3: AES-256 encrypts the example block', () => {
  const key = Uint8Array.from({ length: 32 }, (_, i) => i);
  const out = encryptBlock(expandKey(key), bytes('00112233445566778899aabbccddeeff'));
  assert.equal(toHex(out), '8EA2B7CA516745BFEAFC49904B496089');
});

test('FIPS 197 appendix A.3: the last round key of the example key expansion', () => {
  const key = bytes('603deb1015ca71be2b73aef0857d77811f352c073b6108d72d9810a30914dff4');
  assert.equal(toHex(expandKey(key).subarray(224, 240)), 'FE4890D1E6188D0B046DF344706C631E');
});

test('the harness draws the seed and message of test 0 of every NIST file', () => {
  const [t0, t1] = draws(2);
  assert.equal(toHex(t0.seed), '061550234D158C5EC95595FE04EF7A25767F2E24CC2BC479D09D86DC9ABCFDE7056A8C266F9EF97ED08541DBD2E1FFA1');
  assert.equal(toHex(t0.msg), 'D81C4D8D734FCBFBEADE3D3F8A039FAA2A2C9957E835AD55B22E75BF57BB556AC8');
  assert.equal(t1.seed.length, 48);
  assert.equal(t1.msg.length, 66);
  assert.equal(HARNESS_SEED[47], 47);
});

test('message lengths are 33 (i + 1), and drawing does not change the state passed in', () => {
  assert.deepEqual([0, 1, 99].map(messageLength), [33, 66, 3300]);
  const s = init(HARNESS_SEED);
  const a = randomBytes(s, 48).bytes;
  const b = randomBytes(s, 48).bytes;
  assert.deepEqual(a, b);
  // A draw of 20 bytes is the first 20 of a draw of 32: the counter blocks come first.
  assert.deepEqual(randomBytes(s, 20).bytes, randomBytes(s, 32).bytes.subarray(0, 20));
});

test('a draw of 100 tests is consistent with a draw of fewer', () => {
  const all = draws(100);
  const few = draws(3);
  assert.equal(all.length, 100);
  for (let i = 0; i < 3; i += 1) assert.deepEqual(all[i], few[i]);
  assert.equal(all[99].msg.length, 3300);
});

test('the toy scheme: sizes, public key the reversed secret key, signatures verify', () => {
  for (const i of [0, 1, 7]) {
    const r = record(i);
    assert.equal(r.count, i);
    assert.equal(r.pk.length, PUBLIC_KEY_BYTES);
    assert.equal(r.sk.length, SECRET_KEY_BYTES);
    assert.equal(r.sig.length, SIGNATURE_BYTES);
    assert.deepEqual(Array.from(r.pk), Array.from(r.sk).reverse());
    assert.equal(r.mlen, messageLength(i));
    assert.equal(r.smlen, r.mlen + SIGNATURE_BYTES);
    assert.deepEqual(r.sm.subarray(0, r.mlen), r.msg);
    assert.ok(verify(r.pk, r.msg, r.sig));
    // Its secret key is the first 8 bytes of the stream seeded with the test's seed.
    assert.deepEqual(r.sk, randomBytes(init(r.seed), 8).bytes);
    assert.deepEqual(keygen(init(r.seed)).sk, r.sk);
  }
});

test('the toy scheme refuses a flipped bit of the signature, the message or the key', () => {
  const r = record(0);
  const flip = (b, k) => { const c = Uint8Array.from(b); c[k >> 3] ^= 1 << (k & 7); return c; };
  assert.ok(!verify(r.pk, r.msg, flip(r.sig, 70)));
  assert.ok(!verify(flip(r.pk, 3), r.msg, r.sig));
  // A flipped message bit changes the digest, so the tag no longer matches.
  assert.notEqual(digest(flip(r.msg, 0)), digest(r.msg));
  assert.ok(!verify(r.pk, flip(r.msg, 0), r.sig));
  assert.ok(!verify(r.pk, r.msg, r.sig.subarray(0, 15)));
});
