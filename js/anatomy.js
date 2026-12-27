/* A scheme's anatomy, for another parameter set: the page holds the first
   set's drawing and every set's lengths (data-anatomy), and this draws the
   set a reader picks, with the layout the build used (js/lib/tape.js). It
   loads when the chooser is first touched. */

import { svg } from './lib/svg.js?v=207e5c0fa6bc';
import { tapeSize, tapeShapes, anatomyFigure } from './lib/tape.js?v=99bdf2611d30';

function shape(sh) {
  if (sh.path) return svg('path', { class: sh.class, d: sh.path });
  if (sh.rect) { const [x, y, width, height, rx] = sh.rect; return svg('rect', { class: sh.class, x, y, width, height, rx }); }
  return svg('text', { class: sh.class, x: sh.x, y: sh.y, 'text-anchor': sh.end && 'end' }, sh.text);
}

/** Draws set number `index` in `cases`, in place of the drawing it shows. */
export function draw(cases, index) {
  const data = JSON.parse(cases.dataset.anatomy);
  if (!data.sets[index]) return;
  const { set, spec, caption } = anatomyFigure(data, index);
  const old = cases.querySelector('svg.diagram');
  const id = old.closest('figure').id;
  const { width, height } = tapeSize(spec);
  old.replaceWith(svg('svg', { class: 'diagram dg-tape', width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-labelledby': `${id}-title ${id}-desc` }, [
    svg('title', { id: `${id}-title` }, spec.title),
    svg('desc', { id: `${id}-desc` }, spec.description),
    ...tapeShapes(spec).map(shape),
  ]));
  cases.querySelector('figcaption').textContent = caption;
  cases.dataset.case = set;
}
