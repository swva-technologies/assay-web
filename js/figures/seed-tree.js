/* Interactive figure: which seeds a signer publishes to reveal some rounds'
   seeds through a GGM tree. The logic is js/lib/seed-tree.js; this module
   draws it and takes input. Mounted by js/app.js on
   <figure data-figure="seed-tree">. */

import { svg, h } from '../lib/svg.js?v=207e5c0fa6bc';
import { seedTreeCover, randomOpenedRounds, cryptoRandomInt, leavesBelow } from '../lib/seed-tree.js?v=65d66a4fda6e';

const WIDTH = 720;
const LEVEL_GAP = 58;
const TOP = 22;

export function mount(figure) {
  const caption = figure.querySelector('figcaption');
  const state = { depth: 4, revealed: new Set() };
  // A first state worth looking at: a fixed-weight challenge opening 5 of 16.
  state.revealed = complement(16, randomOpenedRounds(16, 5, cryptoRandomInt));

  const roundsSelect = h('select', { id: 'seed-tree-rounds' }, [8, 16, 32].map((t) =>
    h('option', { value: String(t), selected: t === 16 }, [`${t} rounds`])));
  const openedInput = h('input', { id: 'seed-tree-opened', type: 'number', min: '0', max: '16', value: '5', inputmode: 'numeric' });
  const drawButton = h('button', { type: 'button', class: 'btn btn-primary' }, ['Draw a challenge']);
  const clearButton = h('button', { type: 'button', class: 'btn' }, ['Open every round']);
  const controls = h('div', { class: 'controls' }, [
    h('label', { for: 'seed-tree-rounds' }, ['Rounds t ', roundsSelect]),
    h('label', { for: 'seed-tree-opened' }, ['Opened rounds w ', openedInput]),
    drawButton,
    clearButton,
  ]);
  const scroller = h('div', { class: 'figure-scroll' });
  const readout = h('p', { class: 'readout', 'aria-live': 'polite' });
  const help = h('p', { class: 'readout' }, [
    'Select a round (click, tap, or Enter) to switch it between opened and revealed. ',
    'Solid nodes are the seeds the signer publishes; dashed nodes are seeds the verifier recomputes from them.',
  ]);

  figure.replaceChildren(...[controls, scroller, readout, help, caption].filter(Boolean));

  const leafCount = () => 1 << state.depth;
  const render = () => {
    const { published, derivable } = seedTreeCover(state.depth, state.revealed);
    scroller.replaceChildren(draw(state, new Set(published), new Set(derivable), toggle));
    const t = leafCount();
    const r = state.revealed.size;
    readout.replaceChildren(
      h('strong', {}, [`${t - r} opened, ${r} revealed. `]),
      `The signer publishes ${published.length} tree ${published.length === 1 ? 'seed' : 'seeds'} `,
      `in place of ${r} round ${r === 1 ? 'seed' : 'seeds'}`,
      published.length ? ` (heap-order nodes ${published.join(', ')}).` : '.',
    );
  };
  const toggle = (leaf) => {
    if (state.revealed.has(leaf)) state.revealed.delete(leaf);
    else state.revealed.add(leaf);
    openedInput.value = String(leafCount() - state.revealed.size);
    render();
    scroller.querySelector(`[data-leaf="${leaf}"]`)?.focus();
  };

  roundsSelect.addEventListener('change', () => {
    state.depth = Math.log2(Number(roundsSelect.value));
    const t = leafCount();
    const w = Math.min(t, Math.max(0, Math.round(t * 5 / 16)));
    openedInput.max = String(t);
    openedInput.value = String(w);
    state.revealed = complement(t, randomOpenedRounds(t, w, cryptoRandomInt));
    render();
  });
  drawButton.addEventListener('click', () => {
    const t = leafCount();
    const w = clamp(Number.parseInt(openedInput.value, 10), 0, t);
    openedInput.value = String(w);
    state.revealed = complement(t, randomOpenedRounds(t, w, cryptoRandomInt));
    render();
  });
  clearButton.addEventListener('click', () => {
    state.revealed = new Set();
    openedInput.value = String(leafCount());
    render();
  });
  render();
}

function complement(t, opened) {
  const out = new Set();
  for (let x = 0; x < t; x += 1) if (!opened.has(x)) out.add(x);
  return out;
}

function clamp(n, lo, hi) {
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
}

/* Node i at level floor(log2 i) sits at the centre of the leaves below it. */
function position(depth, i) {
  const level = Math.floor(Math.log2(i));
  const slot = WIDTH / (1 << depth);
  const below = leavesBelow(depth, i);
  const x = ((below[0] + below[below.length - 1] + 1) / 2) * slot;
  return { x, y: TOP + level * LEVEL_GAP };
}

function draw(state, published, derivable, toggle) {
  const { depth, revealed } = state;
  const leaves = 1 << depth;
  const slot = WIDTH / leaves;
  const height = TOP + depth * LEVEL_GAP + 40;
  const root = svg('svg', {
    viewBox: `0 0 ${WIDTH} ${height}`,
    role: 'group',
    'aria-label': `Seed tree with ${leaves} rounds`,
  });
  // Keep leaves tappable on a phone: past 16 rounds the tree scrolls instead of shrinking.
  root.style.minWidth = leaves > 16 ? '44rem' : '20rem';

  const edges = svg('g', { 'aria-hidden': 'true' });
  const nodes = svg('g', { 'aria-hidden': 'true' });
  for (let i = 2; i < 2 * leaves; i += 1) {
    const a = position(depth, i >> 1);
    const b = position(depth, i);
    edges.append(svg('line', { class: 'seed-edge', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
  }
  for (let i = 1; i < leaves; i += 1) {
    const { x, y } = position(depth, i);
    const cls = published.has(i) ? 'seed-node is-published' : derivable.has(i) ? 'seed-node is-derivable' : 'seed-node';
    nodes.append(svg('circle', { class: cls, cx: x, cy: y, r: 8 }));
  }
  root.append(edges, nodes);

  const size = Math.min(28, slot - 4);
  const leafGroup = svg('g');
  for (let x = 0; x < leaves; x += 1) {
    const node = leaves + x;
    const p = position(depth, node);
    const isRevealed = revealed.has(x);
    const cls = ['seed-leaf', isRevealed ? 'is-revealed' : 'is-opened'];
    const label = `Round ${x + 1}: ${isRevealed ? 'revealed' : 'opened'}${published.has(node) ? ', its own seed is published' : ''}`;
    const g = svg('g', {
      class: cls.join(' '),
      'data-leaf': x,
      role: 'button',
      tabindex: 0,
      'aria-pressed': String(isRevealed),
      'aria-label': label,
    }, [
      svg('rect', { x: p.x - size / 2, y: p.y - size / 2, width: size, height: size, rx: 4 }),
      svg('text', { x: p.x, y: p.y + 4, 'text-anchor': 'middle' }, [String(x + 1)]),
    ]);
    if (published.has(node)) {
      g.append(svg('circle', { class: 'seed-node is-published', cx: p.x, cy: p.y + size / 2 + 9, r: 5 }));
    }
    g.addEventListener('click', () => toggle(x));
    g.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggle(x);
      }
    });
    leafGroup.append(g);
  }
  root.append(leafGroup);
  return root;
}
