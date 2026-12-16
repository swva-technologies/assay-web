/* A map's focus (plan §6): selecting a block, by a click, a tap, the
   keyboard or a #block link, lights it and its neighbours on the map and
   shows that block alone below it. The URL hash carries the selection, so
   a block can be linked and the back button returns to the whole map.
   Without this script the boxes are links to the blocks, all listed in
   order below the map. */

import { neighbourhood, moveFrom } from './lib/map.js?v=47587b765877';

export function mount(section) {
  const panel = document.getElementById('blocks');
  if (!panel) return;
  const svgs = [...section.querySelectorAll('svg.map-svg')];
  const articles = new Map([...panel.querySelectorAll('article.map-block')].map((a) => [a.id, a]));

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

  /* Lights a block, its lines and its neighbours on every layout, and fades
     the other lines: for the selected block, and, while the pointer or the
     keyboard is on a box, for that box (a preview; leaving it returns to the
     selection). */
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

  function select(id, { focus = true } = {}) {
    const article = articles.get(id) ?? null;
    selected = article ? id : null;
    light(selected);
    for (const svg of svgs) {
      for (const node of svg.querySelectorAll('.map-node')) {
        if (node.dataset.block === selected) node.setAttribute('aria-current', 'true');
        else node.removeAttribute('aria-current');
      }
    }
    if (selected) rove(selected);
    for (const [key, a] of articles) a.classList.toggle('is-selected', key === id);
    panel.classList.toggle('has-selection', Boolean(article));
    if (article && focus) {
      const heading = article.querySelector('h3');
      heading.focus({ preventScroll: true });
      article.scrollIntoView({ block: 'start' });
    }
  }

  /* The hash names a block, or a place inside one (a goal, a layer): the
     block is selected and the layer that holds the target opened. */
  function fromHash() {
    const id = decodeURIComponent(location.hash.slice(1));
    const target = id ? document.getElementById(id) : null;
    const article = target?.closest('article.map-block');
    if (article) {
      select(article.id, { focus: target === article });
      for (let d = target.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
      if (target !== article) target.scrollIntoView({ block: 'start' });
    } else select(null);
  }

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

  // Escape returns from a block to the map, with focus on the block's box.
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !panel.classList.contains('has-selection')) return;
    const current = [...articles.values()].find((a) => a.classList.contains('is-selected'));
    location.hash = 'map';
    visible().querySelector(`.map-node[data-block="${CSS.escape(current.id)}"]`)?.focus();
  });

  window.addEventListener('hashchange', fromHash);
  fromHash();
}
