/* Interactive figure: Fiat–Shamir with fixed-weight challenges. A message
   is hashed with the commitments into a digest, the digest is expanded to a
   challenge that opens w of t rounds, and flipping one bit of the message
   changes everything; then the number of such challenges, counted exactly.
   The logic is js/lib/challenge.js. Mounted by js/app.js on
   <figure data-figure="fiat-shamir">. */

import { h } from '../lib/svg.js?v=207e5c0fa6bc';
import { challengeCount, log2Big, expandChallenge, digestOf, flipBit } from '../lib/challenge.js?v=096b86541f3c';
import { toHex } from '../lib/keccak.js?v=91bacdae7643';

/** LESS's parameter sets (n = s − 1 keys to open against); the unit tests
    hold this list to content/schemes/less.json. */
export const LESS_SETS = [
  { set: 'LESS-252-192', t: 192, w: 36, n: 1 },
  { set: 'LESS-252-68', t: 68, w: 42, n: 3 },
  { set: 'LESS-252-45', t: 45, w: 34, n: 7 },
  { set: 'LESS-400-220', t: 220, w: 68, n: 1 },
  { set: 'LESS-400-102', t: 102, w: 61, n: 3 },
  { set: 'LESS-548-345', t: 345, w: 75, n: 1 },
  { set: 'LESS-548-137', t: 137, w: 79, n: 3 },
];

// The challenge the first part draws: small enough to show every round.
const SHOWN = { t: 24, w: 6, n: 3 };
const COMMITMENTS = 'the commitments of all 24 rounds';

function digestLine(hex, other) {
  return h('code', { class: 'digest' }, [...hex].map((ch, i) => (other && other[i] !== ch ? h('mark', {}, [ch]) : ch)));
}

function challengeRow(vector, other, label) {
  return h('ol', { class: 'challenge-row', 'aria-label': label }, vector.map((k, i) => {
    const changed = other && other[i] !== k;
    return h('li', {
      class: `${k ? 'is-opened' : 'is-revealed'}${changed ? ' is-changed' : ''}`,
      title: `Round ${i + 1}: ${k ? `opened against key ${k}` : 'revealed'}`,
    }, [k ? String(k) : '·']);
  }));
}

const number = (id, value, min, max) => h('input', { id, type: 'number', value: String(value), min: String(min), max: String(max), inputmode: 'numeric' });
const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : lo);

export function mount(figure) {
  const caption = figure.querySelector('figcaption');

  // Part 1: hash to a challenge.
  const message = h('input', { id: 'fs-message', type: 'text', value: 'Pay Bob 10 coins', maxlength: '64', autocomplete: 'off', spellcheck: 'false' });
  const bit = number('fs-bit', 0, 0, 127);
  const hashControls = h('div', { class: 'controls' }, [
    h('label', { for: 'fs-message' }, ['Message ', message]),
    h('label', { for: 'fs-bit' }, ['Flip bit ', bit]),
  ]);
  const hashOut = h('div', { class: 'fs-out', 'aria-live': 'polite' });

  // Part 2: count the challenges.
  const preset = h('select', { id: 'fs-preset' }, [
    h('option', { value: '' }, ['Your own']),
    ...LESS_SETS.map((s, i) => h('option', { value: String(i), selected: i === 2 }, [s.set])),
  ]);
  const tIn = number('fs-t', 45, 1, 1024);
  const wIn = number('fs-w', 34, 0, 1024);
  const nIn = number('fs-n', 7, 1, 255);
  const countControls = h('div', { class: 'controls' }, [
    h('label', { for: 'fs-preset' }, ['Parameters ', preset]),
    h('label', { for: 'fs-t' }, ['Rounds t ', tIn]),
    h('label', { for: 'fs-w' }, ['Opened w ', wIn]),
    h('label', { for: 'fs-n' }, ['Keys n ', nIn]),
  ]);
  const countOut = h('p', { class: 'readout', 'aria-live': 'polite' });

  figure.replaceChildren(...[
    h('h4', {}, ['Hashing to a challenge']), hashControls, hashOut,
    h('h4', {}, ['Counting the challenges']), countControls, countOut,
    caption,
  ].filter(Boolean));

  const renderHash = () => {
    const bytes = new TextEncoder().encode(message.value);
    if (bytes.length === 0) {
      hashOut.replaceChildren(h('p', { class: 'readout' }, ['Type a message to hash.']));
      return;
    }
    const k = clamp(Number.parseInt(bit.value, 10), 0, 8 * bytes.length - 1);
    bit.max = String(8 * bytes.length - 1);
    if (String(k) !== bit.value) bit.value = String(k);
    const flipped = flipBit(bytes, k);
    const [d1, d2] = [digestOf(COMMITMENTS, bytes), digestOf(COMMITMENTS, flipped)];
    const [x1, x2] = [toHex(d1), toHex(d2)];
    const [c1, c2] = [expandChallenge(d1, SHOWN.t, SHOWN.w, SHOWN.n), expandChallenge(d2, SHOWN.t, SHOWN.w, SHOWN.n)];
    const changedRounds = c1.filter((v, i) => v !== c2[i]).length;
    const changedDigits = [...x1].filter((ch, i) => ch !== x2[i]).length;
    hashOut.replaceChildren(
      h('p', { class: 'label' }, ['The message as typed']),
      digestLine(x1), challengeRow(c1, null, 'Challenge for the message as typed'),
      h('p', { class: 'label' }, [`With bit ${k} flipped (byte ${k >> 3}, now ${JSON.stringify(new TextDecoder().decode(flipped))})`]),
      digestLine(x2, x1), challengeRow(c2, c1, 'Challenge with one bit flipped'),
      h('p', { class: 'readout' }, [h('strong', {}, [`${changedDigits} of 64 hex digits and ${changedRounds} of ${SHOWN.t} rounds changed. `]),
        `Each row is a challenge for ${SHOWN.t} rounds: a number is a round opened against that key, a dot a round whose seed is only revealed.`]),
    );
  };

  const renderCount = () => {
    const t = clamp(Number(tIn.value), 1, 1024);
    const w = clamp(Number(wIn.value), 0, t);
    const n = clamp(Number(nIn.value), 1, 255);
    const count = challengeCount(t, w, n);
    const digits = count.toString();
    countOut.replaceChildren(
      h('strong', {}, [`C(${t}, ${w}) · ${n}^${w} = ${digits.length > 40 ? `${digits.slice(0, 12)}… (${digits.length} digits)` : digits}`]),
      `, about 2^${log2Big(count).toFixed(2)}. A forger who fixes its commitments and hopes the hash lands on a challenge it can answer has one chance in that many for each hash it tries: this is the challenge term of the bound, not the security level.`,
    );
  };

  message.addEventListener('input', renderHash);
  bit.addEventListener('input', renderHash);
  preset.addEventListener('change', () => {
    const s = LESS_SETS[Number(preset.value)];
    if (preset.value !== '' && s) { tIn.value = String(s.t); wIn.value = String(s.w); nIn.value = String(s.n); }
    renderCount();
  });
  for (const input of [tIn, wIn, nIn]) input.addEventListener('input', () => { preset.value = ''; renderCount(); });
  renderHash();
  renderCount();
}
