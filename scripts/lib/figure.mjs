/* Declarative diagrams: a manifest describes a figure as data, and the site
   draws the SVG. A submitted scheme never ships SVG or script of its own:
   raw SVG can carry script, external references and styles, and a picture
   drawn by one renderer reads as one system across schemes.

   Every figure has a "type", a "title" and a "description" (together, the
   text alternative). The types, each in scripts/lib/figures/:

     flow       boxes and arrows at the author's coordinates
     sequence   parties and the messages between them, in time order
     matrix     a grid of entries with regions and brackets
     bits       a bit or byte string as labelled fields, to scale
     tree       a binary tree in heap order, complete or truncated
     stack      layers of boxes and the imports allowed between them
     scene      who holds what, what is done and what travels, with icons
     tape       byte strings to one scale, as ribbons that wrap

   Only flow takes coordinates; the others are laid out from their content.
   Roles carry meaning and are named in the legend under each figure:
   secret (red), public (blue), hashing and randomness (amber), checks
   (green). */

import { esc, isText, rolesUsed, ROLES, ROLE_LABELS } from './figures/common.mjs';
import { t, currentLanguage } from './i18n.mjs';
import * as flow from './figures/flow.mjs';
import * as sequence from './figures/sequence.mjs';
import * as matrix from './figures/matrix.mjs';
import * as bits from './figures/bits.mjs';
import * as tree from './figures/tree.mjs';
import * as stack from './figures/stack.mjs';
import * as scene from './figures/scene.mjs';
import * as tape from './figures/tape.mjs';

export { ROLES, ROLE_LABELS, rolesUsed };
export const FIGURE_TYPES = { flow, sequence, matrix, bits, tree, stack, scene, tape };

/** Problems with a figure spec, as strings; empty when it can be drawn. */
export function checkFigure(spec, where = 'figure') {
  if (!spec || typeof spec !== 'object' || !Object.hasOwn(FIGURE_TYPES, spec.type)) {
    return [`${where}: type must be one of ${Object.keys(FIGURE_TYPES).join(', ')}`];
  }
  const errors = [];
  if (!isText(spec.title, 200)) errors.push(`${where}: title is required (it is the text alternative's name)`);
  if (!isText(spec.description, 2000)) errors.push(`${where}: description is required (it is the text alternative)`);
  return [...errors, ...FIGURE_TYPES[spec.type].check(spec, where)];
}

/** The size a figure is drawn at, in CSS pixels. */
export const figureSize = (spec) => FIGURE_TYPES[spec.type].size(spec);

/** A figure as a right-to-left reader follows it: the parties of a scene or
    a sequence, and the things in a row, start from the right. Strings of
    bytes, matrices and trees keep the order the specifications give them. */
export function mirrored(spec) {
  if (spec.type === 'sequence') return { ...spec, parties: [...spec.parties].reverse() };
  if (spec.type !== 'scene') return spec;
  return {
    ...spec,
    ...(spec.columns ? { columns: [...spec.columns].reverse() } : {}),
    rows: spec.rows.map((row) => (row.items ? { ...row, items: [...row.items].reverse() } : row)),
  };
}

/** The figure as SVG markup, drawn at 1:1. `id` makes the marker and title
    ids unique on the page. */
export function renderFigure(figure, id) {
  const spec = currentLanguage().rtl ? mirrored(figure) : figure;
  const { width, height } = figureSize(spec);
  return [
    `<svg class="diagram dg-${spec.type}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${id}-title ${id}-desc">`,
    `<title id="${id}-title">${esc(spec.title)}</title><desc id="${id}-desc">${esc(spec.description)}</desc>`,
    FIGURE_TYPES[spec.type].draw(spec, id),
    '</svg>',
  ].join('\n');
}

/** The legend for the roles a figure uses; empty when it uses none.
    Several figures that share one legend (a story's steps) are given as a
    list, and the legend names every role any of them uses. */
export function legendHtml(spec, label = 'Colours in this figure') {
  const all = new Set([].concat(spec).flatMap((x) => rolesUsed(x)));
  const used = ROLES.filter((r) => all.has(r));
  if (!used.length) return '';
  return `<ul class="legend" aria-label="${esc(t(label))}">${used.map((r) => `<li><span class="swatch swatch-${r}"></span>${t(ROLE_LABELS[r])}</li>`).join('')}</ul>`;
}
