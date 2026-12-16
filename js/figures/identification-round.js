/* Interactive figure: one round of the group-action identification
   protocol, on a toy code over F_7. The logic is js/lib/monomial.js; this
   module draws it and takes input. Mounted by js/app.js on
   <figure data-figure="identification-round">. */

import { h } from '../lib/svg.js?v=207e5c0fa6bc';
import { G0, act, randomMap, sameMatrix, honestProver, cheatingProver, verify } from '../lib/monomial.js?v=4fce2f9e53a2';
import { cryptoRandomInt } from '../lib/seed-tree.js?v=2a8d219845f3';

function matrixTable(m, label) {
  return h('table', { class: 'matrix', 'aria-label': label }, [
    h('tbody', {}, m.map((row) => h('tr', {}, row.map((x) => h('td', {}, [String(x)]))))),
  ]);
}

/** A monomial map as two rows: where each position goes, and its factor. */
function mapTable(q, label) {
  return h('table', { class: 'matrix map', 'aria-label': label }, [
    h('tbody', {}, [
      h('tr', {}, [h('th', { scope: 'row' }, ['goes to']), ...q.perm.map((p) => h('td', {}, [String(p + 1)]))]),
      h('tr', {}, [h('th', { scope: 'row' }, ['times']), ...q.scale.map((s) => h('td', {}, [String(s)]))]),
    ]),
  ]);
}

const labelled = (title, ...content) => h('div', { class: 'labelled' }, [h('p', { class: 'label' }, [title]), ...content]);

function newKey() {
  for (;;) {
    const secret = randomMap(4, cryptoRandomInt);
    const g1 = act(secret, G0);
    if (!sameMatrix(g1, G0)) return { secret, g1 };
  }
}

export function mount(figure) {
  const caption = figure.querySelector('figcaption');
  let key = newKey();

  const proverSelect = h('select', { id: 'round-prover' }, [
    h('option', { value: 'honest', selected: true }, ['Honest: knows the secret']),
    h('option', { value: 'cheat-0' }, ['Cheating: bets on challenge 0']),
    h('option', { value: 'cheat-1' }, ['Cheating: bets on challenge 1']),
  ]);
  const runButton = h('button', { type: 'button', class: 'btn btn-primary' }, ['Run one round']);
  const manyButton = h('button', { type: 'button', class: 'btn' }, ['Run 1,000 rounds']);
  const keyButton = h('button', { type: 'button', class: 'btn' }, ['New key']);
  const controls = h('div', { class: 'controls' }, [
    h('label', { for: 'round-prover' }, ['Prover ', proverSelect]),
    runButton, manyButton, keyButton,
  ]);
  const keys = h('div', { class: 'round-row' });
  const steps = h('ol', { class: 'round-steps' });
  const readout = h('p', { class: 'readout', 'aria-live': 'polite' });
  figure.replaceChildren(...[controls, keys, steps, readout, caption].filter(Boolean));

  const showKeys = () => {
    keys.replaceChildren(
      labelled('Public code G₀', matrixTable(G0, 'Public code G zero')),
      labelled('Public code G₁ = RREF(G₀ Q)', matrixTable(key.g1, 'Public code G one')),
      h('details', { class: 'labelled' }, [h('summary', {}, ['The secret Q']), mapTable(key.secret, 'The secret map Q')]),
    );
  };

  const prover = () => {
    const choice = proverSelect.value;
    return choice === 'honest' ? honestProver(key.secret, cryptoRandomInt) : cheatingProver(key.g1, Number(choice.slice(-1)), cryptoRandomInt);
  };

  const runOne = () => {
    const p = prover();
    const c = cryptoRandomInt(2);
    const r = p.respond(c);
    const ok = verify(key.g1, p.commitment, c, r);
    const honest = proverSelect.value === 'honest';
    steps.replaceChildren(
      h('li', {}, [labelled('Commit: the prover sends A', matrixTable(p.commitment, 'Commitment A'),
        h('p', { class: 'readout' }, [honest ? 'A = RREF(G₀ Q̃) for a fresh random map Q̃.' : `A = RREF(G${proverSelect.value.slice(-1) === '0' ? '₀' : '₁'} Q̃): ready to answer only challenge ${proverSelect.value.slice(-1)}.`]))]),
      h('li', {}, [labelled('Challenge: the verifier flips a coin', h('p', { class: 'coin' }, [`c = ${c}`]))]),
      h('li', {}, [labelled(`Respond: the prover sends a map r${honest ? (c === 0 ? ' = Q̃' : ' = Q⁻¹ Q̃') : ''}`, mapTable(r, 'Response r'))]),
      h('li', {}, [labelled('Verify: is RREF(G_c r) equal to A?', h('p', { class: ok ? 'verdict is-ok' : 'verdict is-bad' }, [ok ? 'Accepted' : 'Rejected']))]),
    );
    readout.replaceChildren(ok ? 'The verifier accepts.' : 'The verifier rejects: this prover could not answer the challenge it got.');
  };

  const runMany = () => {
    let accepted = 0;
    for (let i = 0; i < 1000; i += 1) {
      const p = prover();
      const c = cryptoRandomInt(2);
      if (verify(key.g1, p.commitment, c, p.respond(c))) accepted += 1;
    }
    readout.replaceChildren(h('strong', {}, [`${accepted} of 1,000 rounds accepted. `]),
      proverSelect.value === 'honest' ? 'An honest prover passes every round.' : 'A prover without the secret passes about half: only the rounds whose challenge matches its bet. After t rounds its chance is 2^−t.');
  };

  runButton.addEventListener('click', runOne);
  manyButton.addEventListener('click', runMany);
  keyButton.addEventListener('click', () => { key = newKey(); showKeys(); runOne(); });
  proverSelect.addEventListener('change', runOne);
  showKeys();
  runOne();
}
