/* Interactive figure: which seeds a signer publishes to reveal some rounds'
   seeds through a GGM tree. The logic is js/lib/seed-tree.js; this module
   draws it and takes input. Mounted by js/app.js on
   <figure data-figure="seed-tree">. */

import { svg, h } from '../lib/svg.js?v=207e5c0fa6bc';
import { say, sayCount } from '../lib/say.js?v=8de074735063';
import { treeLeaves, seedCover, randomOpenedRounds, cryptoRandomInt, leavesBelow, heapIndex } from '../lib/seed-tree.js?v=2a8d219845f3';

const WIDTH = 720;
const LEVEL_GAP = 58;
const TOP = 22;

export function mount(figure) {
  const caption = figure.querySelector('figcaption');
  const state = { t: 16, leaves: treeLeaves(16), revealed: new Set() };
  // A first state worth looking at: a fixed-weight challenge opening 5 of 16.
  state.revealed = complement(16, randomOpenedRounds(16, 5, cryptoRandomInt));

  const roundsSelect = h('select', { id: 'seed-tree-rounds' }, [8, 11, 16, 20, 32].map((t) =>
    h('option', { value: String(t), selected: t === 16 }, [sayCount(t, '{n} round', '{n} rounds')])));
  const openedInput = h('input', { id: 'seed-tree-opened', type: 'number', min: '0', max: '16', value: '5', inputmode: 'numeric' });
  const drawButton = h('button', { type: 'button', class: 'btn btn-primary' }, [say('Draw a challenge')]);
  const clearButton = h('button', { type: 'button', class: 'btn' }, [say('Open every round')]);
  const controls = h('div', { class: 'controls' }, [
    h('label', { for: 'seed-tree-rounds' }, [`${say('Rounds t')} `, roundsSelect]),
    h('label', { for: 'seed-tree-opened' }, [`${say('Opened rounds w')} `, openedInput]),
    drawButton,
    clearButton,
  ]);
  const scroller = h('div', { class: 'figure-scroll' });
  const readout = h('p', { class: 'readout', 'aria-live': 'polite' });
  const help = h('p', { class: 'readout' }, [
    say('Select a round (click, tap, or Enter) to switch it between opened and revealed.'), ' ',
    say('Solid nodes are the seeds the signer publishes; dashed nodes are seeds the verifier recomputes from them.'), ' ',
    say('With 11 or 20 rounds the tree is truncated: one complete subtree per power of two in the number of rounds.'),
  ]);

  figure.replaceChildren(...[controls, scroller, readout, help, caption].filter(Boolean));

  const leafCount = () => state.t;
  const render = () => {
    const { published, derivable } = seedCover(state.leaves, state.revealed);
    scroller.replaceChildren(draw(state, new Set(published), new Set(derivable), toggle));
    const t = leafCount();
    const r = state.revealed.size;
    readout.replaceChildren(
      h('strong', {}, [say('{opened} opened, {revealed} revealed.', { opened: t - r, revealed: r })]), ' ',
      sayCount(published.length, 'The signer publishes {n} tree seed.', 'The signer publishes {n} tree seeds.'), ' ',
      sayCount(r, 'That reveals {n} round seed.', 'That reveals {n} round seeds.'),
      published.length ? ` ${say('Nodes in heap order: {nodes}.', { nodes: published.map(heapIndex).join(', ') })}` : '',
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
    state.t = Number(roundsSelect.value);
    state.leaves = treeLeaves(state.t);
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

/* A leaf sits in its own column; a node sits over the middle of the leaves
   below it, one level per step from the root. */
function position(leaves, slot, node) {
  const below = leavesBelow(leaves, node);
  const x = ((below[0] + below[below.length - 1] + 1) / 2) * slot;
  return { x, y: TOP + node.length * LEVEL_GAP };
}

function draw(state, published, derivable, toggle) {
  const { leaves, revealed } = state;
  const t = leaves.length;
  const slot = WIDTH / t;
  const depth = Math.max(...leaves.map((l) => l.length));
  const height = TOP + depth * LEVEL_GAP + 40;
  const root = svg('svg', {
    viewBox: `0 0 ${WIDTH} ${height}`,
    role: 'group',
    'aria-label': sayCount(t, 'Seed tree with {n} round', 'Seed tree with {n} rounds'),
  });
  // Keep leaves tappable on a phone: past 16 rounds the tree scrolls instead of shrinking.
  root.style.minWidth = t > 16 ? '44rem' : '20rem';

  const leafSet = new Set(leaves);
  const edges = svg('g', { 'aria-hidden': 'true' });
  const nodes = svg('g', { 'aria-hidden': 'true' });
  const all = [...new Set(leaves.flatMap((l) => Array.from({ length: l.length + 1 }, (_, k) => l.slice(0, k))))];
  for (const v of all) {
    if (v === '') continue;
    const a = position(leaves, slot, v.slice(0, -1));
    const b = position(leaves, slot, v);
    edges.append(svg('line', { class: 'seed-edge', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
  }
  for (const v of all) {
    if (leafSet.has(v)) continue;
    const { x, y } = position(leaves, slot, v);
    const cls = published.has(v) ? 'seed-node is-published' : derivable.has(v) ? 'seed-node is-derivable' : 'seed-node';
    nodes.append(svg('circle', { class: cls, cx: x, cy: y, r: 8 }));
  }
  root.append(edges, nodes);

  const size = Math.min(28, slot - 4);
  const leafGroup = svg('g');
  leaves.forEach((leaf, x) => {
    const p = position(leaves, slot, leaf);
    const isRevealed = revealed.has(x);
    const cls = ['seed-leaf', isRevealed ? 'is-revealed' : 'is-opened'];
    const label = published.has(leaf) ? say('Round {n}: revealed, its own seed is published', { n: x + 1 })
      : isRevealed ? say('Round {n}: revealed', { n: x + 1 }) : say('Round {n}: opened', { n: x + 1 });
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
    if (published.has(leaf)) {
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
  });
  root.append(leafGroup);
  return root;
}
