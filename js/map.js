/* A map's focus (plan §6, §12): the map shows how a scheme's blocks fit
   together, and draws the lines of one block at a time. Selecting a box, by
   a click, a tap or Enter, lights it, its lines and its neighbours, and
   shows under the map what the block is for and what it connects to, with
   the way to its card. Pointing at a box or moving to it with the keyboard
   previews the same. A #block link marks that block on the map too. Without
   this script the boxes are links to the blocks' cards and every line is
   drawn. */

import { neighbourhood, moveFrom } from './lib/map.js?v=47587b765877';

export function mount(section) {
  const svgs = [...section.querySelectorAll('svg.map-svg')];
  const infos = new Map([...section.querySelectorAll('.map-info-item')].map((el) => [el.dataset.for, el]));

  // The visible layout: the one the stylesheet shows at this width.
  const visible = () => svgs.find((s) => s.getBoundingClientRect().width > 0) ?? svgs[0];

  let selected = null;

  /* The map is one Tab stop (a roving tabindex): Tab reaches one box, the
     selected one or the last one visited, the arrow keys move between boxes,
     and Tab again leaves the map. The hint says so to a screen reader. */
  function rove(id) {
    for (const svg of svgs) {
      const nodes = [...svg.querySelectorAll('.map-node')];
      const current = nodes.find((n) => n.dataset.block === id) ?? nodes[0];
      for (const n of nodes) n.setAttribute('tabindex', n === current ? '0' : '-1');
    }
  }
  if (document.getElementById('map-hint')) for (const svg of svgs) svg.setAttribute('aria-describedby', 'map-hint');
  rove(null);

  /* Lights a block, its lines and its neighbours on every layout: for the
     selected block, and, while the pointer or the keyboard is on a box, for
     that box (a preview; leaving it returns to the selection). */
  function light(id) {
    for (const svg of svgs) {
      const edges = [...svg.querySelectorAll('.map-edge')];
      const { near, edges: lit } = id ? neighbourhood(edges.map((e) => e.dataset), id) : { near: new Set(), edges: new Set() };
      svg.classList.toggle('has-selection', Boolean(id));
      for (const node of svg.querySelectorAll('.map-node')) {
        node.classList.toggle('is-selected', node.dataset.block === id);
        node.classList.toggle('is-near', near.has(node.dataset.block));
      }
      edges.forEach((e, i) => e.classList.toggle('is-lit', lit.has(i)));
    }
  }

  function select(id) {
    selected = infos.has(id) ? id : null;
    light(selected);
    for (const svg of svgs) {
      for (const node of svg.querySelectorAll('.map-node')) {
        if (node.dataset.block === selected) node.setAttribute('aria-current', 'true');
        else node.removeAttribute('aria-current');
      }
    }
    if (selected) rove(selected);
    for (const [key, el] of infos) el.hidden = key !== selected;
    section.classList.toggle('has-selection', Boolean(selected));
  }

  // A box is a link to its card; here it selects in place, and the text
  // under the map carries the link.
  section.addEventListener('click', (event) => {
    const node = event.target.closest?.('.map-node');
    if (!node) return;
    event.preventDefault();
    select(node.dataset.block);
  });

  const preview = (event) => {
    const node = event.target.closest?.('.map-node');
    if (node) light(node.dataset.block);
  };
  section.addEventListener('focusin', (event) => {
    const node = event.target.closest?.('.map-node');
    if (node) rove(node.dataset.block);
  });
  const restore = (event) => {
    // Moving from one box straight onto another keeps the new preview.
    if (event.relatedTarget?.closest?.('.map-node')) return;
    light(selected);
  };
  section.addEventListener('pointerover', preview);
  section.addEventListener('pointerout', restore);
  section.addEventListener('focusin', preview);
  section.addEventListener('focusout', restore);

  section.addEventListener('keydown', (event) => {
    const node = event.target.closest?.('.map-node');
    if (!node) return;
    const svg = node.ownerSVGElement;
    const boxes = [...svg.querySelectorAll('.map-node')].map((n) => ({ id: n.dataset.block, row: Number(n.dataset.row), x: Number(n.dataset.x) }));
    const next = moveFrom(boxes, node.dataset.block, event.key);
    if (next) {
      event.preventDefault();
      svg.querySelector(`.map-node[data-block="${CSS.escape(next)}"]`).focus();
    }
  });

  // Escape clears the selection, with focus on the block's box.
  section.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !selected) return;
    const id = selected;
    select(null);
    visible().querySelector(`.map-node[data-block="${CSS.escape(id)}"]`)?.focus();
  });

  // A card's link "see it among the other blocks" goes to the map with
  // that block selected.
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[data-on-map]');
    if (link) select(link.dataset.onMap);
  });

  /* The hash names a block's card, or a place inside one (a goal, a
     layer): the map marks that block. Any other hash leaves the map as it is. */
  function fromHash() {
    const id = decodeURIComponent(location.hash.slice(1));
    const article = id ? document.getElementById(id)?.closest('article.map-block') : null;
    if (article) select(article.id);
  }
  window.addEventListener('hashchange', fromHash);
  fromHash();
}
