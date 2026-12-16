/* Interactive figure: one known-answer test, from the harness's generator
   to the .rsp record and the runner's check on each field. The generator is
   the NIST harness's AES-256 CTR_DRBG, run here in the browser
   (js/lib/nist-drbg.js); the scheme is Assay's toy from its harness
   self-test (js/lib/toy-scheme.js), so every field of the record is real.
   Mounted by js/app.js on <figure data-figure="kat-record">. */

import { h } from '../lib/svg.js?v=207e5c0fa6bc';
import { draws, toHex, messageLength, HARNESS_SEED } from '../lib/nist-drbg.js?v=9a07c68d0c66';
import { record, verify, NAME, PUBLIC_KEY_BYTES, SECRET_KEY_BYTES, SIGNATURE_BYTES } from '../lib/toy-scheme.js?v=9fe8d5fcc50e';

/* Test 0 of every NIST signature .rsp file, as Assay's self-test checks it
   (scripts/KatSelfTest.lean, harnessDraws). */
const NIST_TEST_0 = {
  seed: '061550234D158C5EC95595FE04EF7A25767F2E24CC2BC479D09D86DC9ABCFDE7056A8C266F9EF97ED08541DBD2E1FFA1',
  msg: 'D81C4D8D734FCBFBEADE3D3F8A039FAA2A2C9957E835AD55B22E75BF57BB556AC8',
};

const TESTS = 100;
const SHOWN_BYTES = 48; // a long value is shown up to here, then its length

function value(bytes, cls) {
  const hex = toHex(bytes.subarray(0, SHOWN_BYTES));
  const more = bytes.length > SHOWN_BYTES ? ` … (${bytes.length} bytes)` : '';
  return h('code', { class: cls ?? 'hex-value' }, [hex, more]);
}

/* What Assay.Kat.Runner.checkScheme checks of each field of test i. */
const CHECKS = {
  count: (i) => `Numbered in order: count = ${i}.`,
  seed: () => 'Equal to the harness’s draw for this test.',
  mlen: (i) => `33 (i + 1) = ${messageLength(i)}, and the message has that many bytes.`,
  msg: () => 'Equal to the harness’s draw for this test.',
  pk: () => `${PUBLIC_KEY_BYTES} bytes, the scheme’s size. For the first KAT_KEYGEN_TESTS tests: equal to the model’s key generation from the seed.`,
  sk: () => `${SECRET_KEY_BYTES} bytes, the scheme’s size. For the first KAT_KEYGEN_TESTS tests: equal to the model’s key generation from the seed.`,
  smlen: () => 'The length of sm; what follows the message is a signature length the scheme admits.',
  sm: () => 'Begins with the message. For the first KAT_SIGN_TESTS tests: equal to the message followed by the model’s signature. For the first KAT_VERIFY_TESTS: the model accepts the signature; for the first KAT_REJECT_TESTS: it refuses modified inputs.',
};

function smValue(r) {
  // The signed message: the message (shortened), then the signature, marked.
  const msg = toHex(r.msg.subarray(0, 8));
  return h('code', { class: 'hex-value' }, [
    msg, r.msg.length > 8 ? `… (${r.msg.length} bytes of message) ` : '',
    h('mark', {}, [toHex(r.sig)]),
  ]);
}

export function mount(figure) {
  const caption = figure.querySelector('figcaption');
  const input = h('input', { id: 'kat-test', type: 'number', value: '0', min: '0', max: String(TESTS - 1), inputmode: 'numeric', 'aria-describedby': 'kat-hint' });
  const controls = h('div', { class: 'controls' }, [
    h('label', { for: 'kat-test' }, ['Test ', input]),
    h('p', { id: 'kat-hint', class: 'readout' }, [`0 to ${TESTS - 1}, as in a NIST file. The generator is seeded once with the bytes 0, 1, …, 47 and runs through every earlier test.`]),
  ]);
  const harness = h('div', { 'aria-live': 'polite' });
  const out = h('div', { class: 'figure-scroll' });
  const readout = h('p', { class: 'readout', 'aria-live': 'polite' });
  figure.replaceChildren(...[controls, harness, out, readout, caption].filter(Boolean));

  let all = null; // the draws of all 100 tests, computed on first use
  const render = () => {
    const i = Number(input.value);
    const ok = Number.isInteger(i) && i >= 0 && i < TESTS && input.value.trim() !== '';
    input.setAttribute('aria-invalid', String(!ok));
    if (!ok) {
      readout.replaceChildren(`Enter a test number from 0 to ${TESTS - 1}.`);
      return;
    }
    all ??= draws(TESTS);
    const r = record(i, all);
    const matches = i === 0 && toHex(r.seed) === NIST_TEST_0.seed && toHex(r.msg) === NIST_TEST_0.msg;
    harness.replaceChildren(
      h('p', { class: 'label' }, ['The harness’s draws']),
      h('p', { class: 'readout' }, [`Seeded with ${toHex(HARNESS_SEED.subarray(0, 4))}…2F, the generator draws for test ${i} a 48-byte seed and then a ${messageLength(i)}-byte message. The seed then reseeds the scheme’s own stream, which key generation and signing consume in turn.`]),
      ...(i === 0 ? [h('p', { class: 'readout' }, [
        matches ? h('strong', {}, ['Same seed and message as test 0 of every NIST signature file']) : h('strong', {}, ['Differs from the NIST files’ test 0']),
        matches ? ', which is what Assay’s self-test checks its own generator against.' : '. This should not happen; please report it.',
      ])] : []),
    );
    const fields = [
      ['count', h('code', {}, [String(r.count)])],
      ['seed', value(r.seed)],
      ['mlen', h('code', {}, [String(r.mlen)])],
      ['msg', value(r.msg)],
      ['pk', value(r.pk)],
      ['sk', value(r.sk)],
      ['smlen', h('code', {}, [String(r.smlen)])],
      ['sm', smValue(r)],
    ];
    out.replaceChildren(h('table', { class: 'rsp-table' }, [
      h('caption', {}, [`Test ${i} of the toy’s .rsp file, one line per field`]),
      h('thead', {}, [h('tr', {}, ['Field', 'Value', 'What the runner checks'].map((t) => h('th', { scope: 'col' }, [t])))]),
      h('tbody', {}, fields.map(([k, v]) => h('tr', {}, [h('th', { scope: 'row' }, [h('code', {}, [k])]), h('td', {}, [v]), h('td', {}, [CHECKS[k](i)])]))),
    ]));
    readout.replaceChildren(
      h('strong', {}, [`${NAME}: ${SIGNATURE_BYTES}-byte signature, `, verify(r.pk, r.msg, r.sig) ? 'accepted' : 'rejected']),
      ' by the toy’s verification. The marked bytes of sm are the signature: an 8-byte nonce from the stream, then the tag.',
    );
  };
  input.addEventListener('input', render);
  render();
}
