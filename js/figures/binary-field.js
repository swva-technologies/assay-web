/* Interactive figure: one multiplication in F_{2^8}, the AES field, step by
   step: the carry-less product, then reduction by folding x^8 back down,
   as Assay's executable arithmetic does it. The logic is js/lib/gf2n.js.
   Mounted by js/app.js on <figure data-figure="binary-field">. */

import { h } from '../lib/svg.js?v=207e5c0fa6bc';
import { say } from '../lib/say.js?v=8de074735063';
import { AES, clmulSteps, reduceSteps, polynomial, hex, binary } from '../lib/gf2n.js?v=b2e3cff1128e';

const WIDE = 15; // a product of two bytes has degree at most 14

const byteInput = (id, value) => h('input', {
  id, class: 'byte', type: 'text', value, maxlength: '2', size: '3', pattern: '[0-9a-fA-F]{1,2}',
  inputmode: 'text', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'bf-hint',
});

function bitsCell(v, digits = WIDE) {
  // Binary, highest power on the left, padded to the product's width.
  return h('td', { class: 'bits' }, [binary(v, digits)]);
}

function row(label, v, note, cls) {
  return h('tr', cls ? { class: cls } : {}, [h('th', { scope: 'row' }, [label]), bitsCell(v), h('td', { class: 'hex' }, [hex(v, v > 255 ? 4 : 2)]), h('td', { class: 'poly' }, [note ?? polynomial(v)])]);
}

export function mount(figure) {
  const caption = figure.querySelector('figcaption');
  const aIn = byteInput('bf-a', '57');
  const bIn = byteInput('bf-b', '83');
  const controls = h('div', { class: 'controls' }, [
    h('label', { for: 'bf-a' }, ['a = 0x', aIn]),
    h('label', { for: 'bf-b' }, ['b = 0x', bIn]),
    h('p', { id: 'bf-hint', class: 'readout' }, [say('Two hexadecimal digits each. FIPS 197’s example is 57 · 83 = c1.')]),
  ]);
  const out = h('div', { class: 'figure-scroll' });
  const readout = h('p', { class: 'readout', 'aria-live': 'polite' });
  figure.replaceChildren(...[controls, out, readout, caption].filter(Boolean));

  const parse = (input) => {
    const ok = /^[0-9a-f]{1,2}$/i.test(input.value.trim());
    input.setAttribute('aria-invalid', String(!ok));
    return ok ? Number.parseInt(input.value.trim(), 16) : null;
  };

  const render = () => {
    const a = parse(aIn);
    const b = parse(bIn);
    if (a === null || b === null) {
      readout.replaceChildren(say('Enter two hexadecimal digits for each byte.'));
      return;
    }
    const { product, rows } = clmulSteps(a, b);
    const { result, steps } = reduceSteps(product, AES);
    const body = [
      h('tr', { class: 'section' }, [h('th', { colspan: '4', scope: 'colgroup' }, [say('Carry-less product: a shifted by each set bit of b, added with XOR')])]),
      ...rows.map((r) => row(`a · x^${r.bit}`, r.value)),
      ...(rows.length ? [] : [row('(b = 0)', 0)]),
      row('a · b', product, null, 'total'),
      h('tr', { class: 'section' }, [h('th', { colspan: '4', scope: 'colgroup' }, [say('Reduction: x^8 = x^4 + x^3 + x + 1, so fold the part from x^8 up back down')])]),
      ...steps.flatMap((s, i) => [
        row(say('high part {n}', { n: i + 1 }), s.hi << 8, say('{polynomial}, times x^8', { polynomial: polynomial(s.hi) })),
        row(say('folded'), s.fold, `(${polynomial(s.hi)}) · (x^4 + x^3 + x + 1)`),
        row(say('low part'), s.lo),
        row(say('sum'), s.next, null, 'total'),
      ]),
      ...(steps.length ? [] : [h('tr', {}, [h('td', { colspan: '4' }, [say('Nothing to fold: the product is already below x^8.')])])]),
    ];
    out.replaceChildren(h('table', { class: 'bit-table' }, [
      h('thead', {}, [h('tr', {}, [say('Step'), say('Bits, x^14 … x^0'), say('Hex'), say('Polynomial')].map((t) => h('th', { scope: 'col' }, [t])))]),
      h('tbody', {}, body),
    ]));
    readout.replaceChildren(h('strong', {}, [h('bdi', {}, [`0x${hex(a)} · 0x${hex(b)} = 0x${hex(result)}`])]), ' ', say('in F_2^8, that is {polynomial}.', { polynomial: polynomial(result) }));
  };

  aIn.addEventListener('input', render);
  bIn.addEventListener('input', render);
  render();
}
