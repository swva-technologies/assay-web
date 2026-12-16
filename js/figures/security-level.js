/* Interactive figure: Assay's security-level check (Assay/SecurityLevel.lean)
   on a bound the reader writes, term by term. Each term is count / space on
   exact integers; the check is the one each scheme decides in Lean by kernel
   evaluation. The logic is js/lib/security-level.js. Mounted by js/app.js on
   <figure data-figure="security-level">. */

import { h } from '../lib/svg.js?v=207e5c0fa6bc';
import { CATEGORIES, parseQuantity, check } from '../lib/security-level.js?v=b2acae6f0cb8';
import { LESS_SETS, log2Big } from '../lib/challenge.js?v=11f6c824e7d4';

const MAX_TERMS = 8;

/* Presets: the challenge-space term of each LESS parameter set,
   1 / (C(t, w) · (s − 1)^w), alone. One term of the bound, not the bound. */
const PRESETS = LESS_SETS.map((s) => ({
  label: `${s.set}: its challenge term alone`,
  category: s.category,
  terms: [{ count: '1', space: s.n === 1 ? `C(${s.t},${s.w})` : `C(${s.t},${s.w})*${s.n}^${s.w}` }],
}));

/* Small numbers as they are; large ones as a power of two, to two decimals. */
const size = (x) => (x < 2n ** 20n ? x.toString() : `2^${log2Big(x).toFixed(2)}`);

export function mount(figure) {
  const caption = figure.querySelector('figcaption');
  const category = h('select', { id: 'sl-category' }, CATEGORIES.map((c) => h('option', { value: String(c.category) }, [`Category ${c.category}: ${c.bits} bits`])));
  const preset = h('select', { id: 'sl-preset' }, [
    h('option', { value: '' }, ['Your own']),
    ...PRESETS.map((p, i) => h('option', { value: String(i) }, [p.label])),
  ]);
  const add = h('button', { type: 'button', class: 'btn' }, ['Add a term']);
  const controls = h('div', { class: 'controls' }, [
    h('label', { for: 'sl-preset' }, ['Start from ', preset]),
    h('label', { for: 'sl-category' }, ['Target ', category]),
  ]);
  const list = h('ol', { class: 'sl-terms' });
  const hint = h('p', { id: 'sl-hint', class: 'readout' }, ['Write each count and space as a whole number, a power such as 2^128, a binomial coefficient such as C(192,36), or a product of these with *.']);
  const rule = h('p', { class: 'label' });
  const out = h('div', { class: 'figure-scroll' });
  const readout = h('p', { class: 'readout', 'aria-live': 'polite' });
  figure.replaceChildren(...[controls, hint, list, add, rule, out, readout, caption].filter(Boolean));

  const rows = [];
  const addRow = (count = '1', space = '2^130') => {
    const n = rows.length + 1;
    const c = h('input', { type: 'text', value: count, 'aria-label': `Term ${n}: count`, 'aria-describedby': 'sl-hint', autocomplete: 'off', spellcheck: 'false', class: 'quantity' });
    const s = h('input', { type: 'text', value: space, 'aria-label': `Term ${n}: space`, 'aria-describedby': 'sl-hint', autocomplete: 'off', spellcheck: 'false', class: 'quantity' });
    const remove = h('button', { type: 'button', class: 'btn', 'aria-label': `Remove term ${n}` }, ['Remove']);
    const li = h('li', {}, [c, ' / ', s, ' ', remove]);
    const row = { c, s, li };
    rows.push(row);
    for (const el of [c, s]) el.addEventListener('input', () => { preset.value = ''; render(); });
    remove.addEventListener('click', () => {
      rows.splice(rows.indexOf(row), 1);
      preset.value = '';
      relabel();
      render();
      add.focus();
    });
  };
  const relabel = () => {
    list.replaceChildren(...rows.map((r) => r.li));
    rows.forEach((r, i) => {
      r.c.setAttribute('aria-label', `Term ${i + 1}: count`);
      r.s.setAttribute('aria-label', `Term ${i + 1}: space`);
      r.li.lastChild.setAttribute('aria-label', `Remove term ${i + 1}`);
    });
    add.disabled = rows.length >= MAX_TERMS;
  };

  const render = () => {
    const target = CATEGORIES.find((c) => String(c.category) === category.value);
    const level = target.bits;
    const terms = [];
    let bad = null;
    for (const [i, r] of rows.entries()) {
      for (const [el, key] of [[r.c, 'count'], [r.s, 'space']]) {
        try {
          const v = parseQuantity(el.value);
          el.setAttribute('aria-invalid', 'false');
          (terms[i] ??= {})[key] = v;
        } catch (e) {
          el.setAttribute('aria-invalid', 'true');
          bad ??= `Term ${i + 1}, ${key}: ${e.message}.`;
        }
      }
    }
    if (bad) {
      out.replaceChildren();
      rule.replaceChildren();
      readout.replaceChildren(bad);
      return;
    }
    if (terms.length === 0) {
      out.replaceChildren();
      rule.replaceChildren();
      readout.replaceChildren('No terms: an empty bound is 0, which meets any level, and says nothing. Add the terms of a proved bound.');
      return;
    }
    const r = check(level, terms);
    const need = level + r.slack;
    out.replaceChildren(h('table', { class: 'bit-table' }, [
      h('caption', { class: 'visually-hidden' }, [`The terms, each checked within ${need} bits`]),
      h('thead', {}, [h('tr', {}, ['Term', 'count', 'space', 'Bits, ⌊log₂(space / count)⌋', `Within ${need}`].map((t) => h('th', { scope: 'col' }, [t])))]),
      h('tbody', {}, r.rows.map((t, i) => h('tr', {}, [
        h('th', { scope: 'row' }, [String(i + 1)]),
        h('td', { class: 'hex' }, [size(t.count)]),
        h('td', { class: 'hex' }, [size(t.space)]),
        h('td', {}, [t.bits === null ? 'none: the count is 0' : String(t.bits)]),
        h('td', {}, [t.within ? 'yes' : h('strong', {}, ['no'])]),
      ]))),
    ]));
    rule.replaceChildren(`Category ${target.category} asks for the classical cost of ${target.attack}, ${level} bits. Each term must be within ${level} + ${r.slack} = ${need} bits: count · 2^${need} ≤ space.`);
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const sentence = `${plural(terms.length, 'term')}, so slack ${r.slack}: at most 2^${r.slack} = ${plural(2 ** r.slack, 'term')}. `;
    readout.replaceChildren(sentence, r.meets
      ? h('strong', {}, [`Meets ${level} bits: the sum is at most 2^−${level}`])
      : h('strong', {}, [`Does not meet ${level} bits with these terms`]),
    r.meets
      ? ' (Bound.value_le_of_meets). The check is only as complete as the list: a term left out says nothing about itself.'
      : '. Meeting the check is sufficient, not necessary: a bound that fails it may still be small, but this check does not show it.');
  };

  const load = (p) => {
    rows.length = 0;
    for (const t of p.terms) addRow(t.count, t.space);
    category.value = String(p.category);
    relabel();
    render();
  };
  preset.addEventListener('change', () => { if (preset.value !== '') load(PRESETS[Number(preset.value)]); });
  category.addEventListener('change', render);
  add.addEventListener('click', () => { addRow(); relabel(); preset.value = ''; render(); rows.at(-1).c.focus(); });
  preset.value = '0';
  load(PRESETS[0]);
}
