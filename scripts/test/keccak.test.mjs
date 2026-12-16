import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sha3_256, shake128, shake256, toHex } from '../../js/lib/keccak.js';

/* The browser's SHA-3 against Node's (OpenSSL's), at every length around
   the block boundaries of each rate, and FIPS 202's empty-input values. */

test('FIPS 202 values for the empty input', () => {
  assert.equal(toHex(sha3_256('')), 'a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a');
  assert.equal(toHex(shake128('', 32)), '7f9c2ba4e88f827d616045507605853ed73b8093f6efbc88eb1a6eacfa66ef26');
  assert.equal(toHex(shake256('', 32)), '46b9dd2b0ba88d13233b3feb743eeb243fcd52ea62b81b82b50c27646ed5762f');
});

test('agrees with Node at and around every block boundary', () => {
  for (let len = 0; len <= 3 * 168 + 2; len += 1) {
    const m = Uint8Array.from({ length: len }, (_, i) => (i * 37 + len) & 255);
    assert.equal(toHex(sha3_256(m)), createHash('sha3-256').update(m).digest('hex'), `sha3-256, ${len} bytes`);
    assert.equal(toHex(shake128(m, 64)), createHash('shake128', { outputLength: 64 }).update(m).digest('hex'), `shake128, ${len} bytes`);
  }
});

test('long outputs squeeze across blocks', () => {
  for (const out of [1, 167, 168, 169, 500]) {
    assert.equal(toHex(shake128('abc', out)), createHash('shake128', { outputLength: out }).update('abc').digest('hex'));
    assert.equal(toHex(shake256('abc', out)), createHash('shake256', { outputLength: out }).update('abc').digest('hex'));
  }
});
