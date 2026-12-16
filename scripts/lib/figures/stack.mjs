/* stack: layers of boxes, top first, with the imports allowed between them
   (a library's layering). Within a layer the boxes share the width equally;
   an import goes from a box to a box in a lower layer.

   { "type": "stack", "title", "description",
     "width": 720,                                  // optional, 320 to 1200
     "layers": [ [ { "id": "sig", "label": "Signatures", "lines": ["on VCVio"], "role" } ],
                 [ { "id": "red", "label": "Reductions" }, { "id": "kat", "label": "Harness" } ] ],
     "imports": [ { "from": "sig", "to": "red" } ] }

   An import to the next layer is drawn straight down; one that skips layers
   runs down a gutter on the right, one track per import, so it never crosses
   a box. */

import { esc, isId, isInt, isText, checkRole, textWidth, boxRole, textRole, arrowMarker, centred, MAX_HEIGHT } from './common.mjs';

const PAD = 16;
const GAP_X = 16;
const GAP_Y = 46;

const TRACK = 14;

const width = (spec) => spec.width ?? 720;
const skips = (spec, placed) => (spec.imports ?? []).filter((e) => placed.get(e.to).layer - placed.get(e.from).layer > 1);
const layerHeight = (layer) => 30 + Math.max(0, ...layer.map((b) => (b.lines?.length ?? 0))) * 18;

/** Box positions. The boxes leave room on the right for one gutter track per
    layer-skipping import. */
function boxes(spec) {
  const layerOf = new Map(spec.layers.flatMap((l, li) => l.map((b) => [b.id, li])));
  const tracks = (spec.imports ?? []).filter((e) => layerOf.get(e.to) - layerOf.get(e.from) > 1).length;
  const gutter = tracks ? tracks * TRACK + 8 : 0;
  const out = new Map();
  let y = PAD;
  spec.layers.forEach((layer, li) => {
    const h = layerHeight(layer);
    const w = (width(spec) - 2 * PAD - gutter - GAP_X * (layer.length - 1)) / layer.length;
    layer.forEach((b, i) => out.set(b.id, { ...b, layer: li, x: PAD + i * (w + GAP_X), y, w, h }));
    y += h + GAP_Y;
  });
  return { boxes: out, height: y - GAP_Y + PAD };
}

export function check(spec, where) {
  const errors = [];
  if (spec.width !== undefined && !isInt(spec.width, 320, 1200)) errors.push(`${where}: width must be 320 to 1200`);
  if (!Array.isArray(spec.layers) || spec.layers.length < 1 || spec.layers.length > 8 || !spec.layers.every((l) => Array.isArray(l) && l.length >= 1 && l.length <= 6)) {
    return [...errors, `${where}: layers must be 1 to 8 layers of 1 to 6 boxes`];
  }
  const ids = new Set();
  spec.layers.forEach((layer, li) => layer.forEach((b, i) => {
    const at = `${where}.layers[${li}][${i}]`;
    if (!isId(b.id)) errors.push(`${at}: id must match [a-z][\\w-]*`);
    else if (ids.has(b.id)) errors.push(`${at}: duplicate id ${b.id}`);
    ids.add(b.id);
    if (!isText(b.label, 40)) errors.push(`${at}: label is required (at most 40 characters)`);
    if (b.lines !== undefined && (!Array.isArray(b.lines) || b.lines.length > 4 || !b.lines.every((l) => isText(l, 60)))) errors.push(`${at}: lines must be at most 4 strings`);
    checkRole(b.role, at, errors);
  }));
  if (errors.length) return errors;
  const { boxes: placed, height } = boxes(spec);
  for (const b of placed.values()) {
    if (textWidth(b.label, 'title') > b.w - 12) errors.push(`${where}: "${b.label}" is too wide for its box`);
    for (const l of b.lines ?? []) if (textWidth(l) > b.w - 12) errors.push(`${where}: line "${l}" is too wide for its box`);
  }
  for (const [i, e] of (spec.imports ?? []).entries()) {
    const at = `${where}.imports[${i}]`;
    if (!placed.has(e.from) || !placed.has(e.to)) errors.push(`${at}: from and to must name boxes`);
    else if (placed.get(e.to).layer <= placed.get(e.from).layer) errors.push(`${at}: an import goes to a lower layer`);
  }
  if (errors.length) return errors;
  if (height > MAX_HEIGHT) errors.push(`${where}: the figure would be ${height}px tall`);
  return errors;
}

export const size = (spec) => ({ width: width(spec), height: boxes(spec).height });

export function draw(spec, id) {
  const { boxes: placed } = boxes(spec);
  const marker = `${id}-arrow`;
  const parts = [arrowMarker(marker)];
  // Spread the ends of a box's arrows along its edge, ordered by where the
  // other end is, so arrows leave and arrive apart and do not cross there.
  // An import down the gutter counts as coming from (or going to) the right.
  const imports = spec.imports ?? [];
  const long = skips(spec, placed);
  const otherEnd = (e, side) => {
    if (long.includes(e)) return width(spec) + long.indexOf(e);
    const b = placed.get(side === 'from' ? e.to : e.from);
    return b.x + b.w / 2;
  };
  const endX = (box, e, side) => {
    const list = imports.filter((f) => f[side] === box.id).sort((p, q) => otherEnd(p, side) - otherEnd(q, side));
    return box.x + (box.w * (list.indexOf(e) + 1)) / (list.length + 1);
  };
  for (const e of imports) {
    const a = placed.get(e.from);
    const b = placed.get(e.to);
    const sx = endX(a, e, 'from');
    const ex = endX(b, e, 'to');
    const sy = a.y + a.h;
    const ey = b.y - 4;
    const k = long.indexOf(e);
    if (k < 0) {
      const m = sy + GAP_Y / 2;
      parts.push(`<path class="dg-arrow" d="M${sx} ${sy}C${sx} ${m} ${ex} ${m} ${ex} ${ey}" marker-end="url(#${marker})"/>`);
    } else {
      // Down into the gap below the source, across to this import's track,
      // down the gutter, back across in the gap above the target, and down.
      const gx = width(spec) - PAD - k * TRACK - 4;
      const y1 = sy + GAP_Y / 2 - 6 + (k % 3) * 4;
      const y2 = b.y - GAP_Y / 2 + 2 + (k % 3) * 4;
      parts.push(`<path class="dg-arrow" d="M${sx} ${sy}V${y1}H${gx}V${y2}H${ex}V${ey}" marker-end="url(#${marker})"/>`);
    }
  }
  for (const b of placed.values()) {
    const cx = b.x + b.w / 2;
    parts.push(`<g class="dg-node" data-node="${esc(b.id)}"><rect class="dg-box${boxRole(b.role)}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="8"/>`);
    parts.push(`<text class="dg-title${textRole(b.role)}" x="${cx}" y="${b.y + 21}" text-anchor="middle">${esc(b.label)}</text>`);
    (b.lines ?? []).forEach((l, k) => parts.push(centred(cx, b.y + 21 + (k + 1) * 18, l)));
    parts.push('</g>');
  }
  return parts.join('\n');
}
