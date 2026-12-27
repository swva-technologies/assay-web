/* The tape figure's layout, with no DOM: byte (or bit) strings drawn to one
   scale as ribbons that wrap like lines of text, one box a part a row. The build draws a tape from these shapes
   (scripts/lib/figures/tape.mjs) and so does the page, when a reader picks
   another parameter set in a scheme's anatomy (js/anatomy.js): one layout,
   so the drawing the script makes is the one the build would have made. */

export const PAD = 8;
const ROW_H = 14;
const ROW_GAP = 3;
const ROW_PITCH = ROW_H + ROW_GAP;
const CALLOUT_H = 15;
const HEAD_H = 22;
const KEY_H = 18;
const STRING_GAP = 16;
export const DEFAULT_WIDTH = 280;
/* The average advance of the small text, as the build estimates it
   (scripts/lib/figures/common.mjs PX.small). */
export const SMALL = 6.6;

const widthOf = (spec) => spec.width ?? DEFAULT_WIDTH;
const total = (s) => s.parts.reduce((n, p) => n + p.length, 0);
const rowsOf = (s, perRow) => Math.ceil(total(s) / perRow);
const withKey = (spec) => spec.key !== false;
const fill = (role) => `dg-part${role && role !== 'neutral' ? ` dg-${role} dg-tint-${role}` : ''}`;

/** 4066 → "4,066". */
export const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** 4066, "byte" → "4,066 bytes". */
export const sized = (n, unit) => `${grouped(n)} ${unit}${n === 1 ? '' : 's'}`;

/** One string's ribbon, measured from its own top: each part as one box a
    row it runs through, and where its number goes. A part too narrow for
    its number gets a callout above the first row or below the last one,
    whichever it touches; a narrow part in the middle is named by the key
    alone. */
function ribbon(s, spec) {
  const inner = widthOf(spec) - 2 * PAD;
  const px = inner / spec.perRow;
  const X = (u) => +(PAD + u * px).toFixed(2);
  const rows = rowsOf(s, spec.perRow);
  const segs = [];
  const numbers = [];
  const above = [];
  const below = [];
  let offset = 0;
  s.parts.forEach((p, j) => {
    const a = offset;
    const b = offset + p.length;
    offset = b;
    const r0 = Math.floor(a / spec.perRow);
    const r1 = Math.floor((b - 1) / spec.perRow);
    const label = String(j + 1);
    const need = label.length * SMALL + 8;
    let placed = false;
    for (let r = r0; r <= r1; r += 1) {
      const x0 = X(Math.max(a, r * spec.perRow) - r * spec.perRow);
      const x1 = X(Math.min(b, (r + 1) * spec.perRow) - r * spec.perRow);
      segs.push({ x: x0, row: r, w: +(x1 - x0).toFixed(2), class: fill(p.role) });
      if (!placed && x1 - x0 >= need) { numbers.push({ x: x0 + 4, row: r, label }); placed = true; }
    }
    if (placed) return;
    const mid = (r) => (X(Math.max(a, r * spec.perRow) - r * spec.perRow) + X(Math.min(b, (r + 1) * spec.perRow) - r * spec.perRow)) / 2;
    if (r1 === rows - 1) below.push({ cx: mid(r1), label });
    else if (r0 === 0) above.push({ cx: mid(0), label });
  });
  // Callouts keep their order and do not overlap: pushed right, then back inside.
  const spread = (list) => {
    const w = (c) => c.label.length * SMALL + 4;
    list.forEach((c, i) => { c.x = Math.max(c.cx, PAD + w(c) / 2, i ? list[i - 1].x + (w(list[i - 1]) + w(c)) / 2 : 0); });
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const c = list[i];
      c.x = Math.min(c.x, i === list.length - 1 ? PAD + inner - w(c) / 2 : list[i + 1].x - (w(list[i + 1]) + w(c)) / 2);
    }
    return list;
  };
  return { rows, segs, numbers, above: spread(above), below: spread(below) };
}

const ribbonHeight = (r) => (r.above.length ? CALLOUT_H : 0) + r.rows * ROW_PITCH - ROW_GAP + (r.below.length ? CALLOUT_H : 0);

export function tapeSize(spec) {
  const height = spec.strings.reduce((h, s) => h + HEAD_H + ribbonHeight(ribbon(s, spec)) + (withKey(spec) ? 8 + s.parts.length * KEY_H : 0), 0)
    + STRING_GAP * (spec.strings.length - 1);
  return { width: widthOf(spec), height: PAD + height + PAD };
}

/** The tape as shapes, in drawing order:
      { path: d, class }                       a callout's leader
      { rect: [x, y, width, height, rx], class }  a part's box in a row, or its swatch in the key
      { text, x, y, class, end? }              text; `end` anchors it at its end */
export function tapeShapes(spec) {
  const width = widthOf(spec);
  const shapes = [];
  let y = PAD;
  for (const s of spec.strings) {
    shapes.push({ text: s.label, x: PAD, y: y + 15, class: 'dg-title' });
    shapes.push({ text: sized(total(s), spec.unit), x: width - PAD, y: y + 15, class: 'dg-small', end: true });
    y += HEAD_H;
    const r = ribbon(s, spec);
    const top = y + (r.above.length ? CALLOUT_H : 0);
    const Y = (row) => top + row * ROW_PITCH;
    const bottom = Y(r.rows) - ROW_GAP;
    for (const g of r.segs) shapes.push({ rect: [g.x, Y(g.row), g.w, ROW_H, 0], class: g.class });
    for (const n of r.numbers) shapes.push({ text: n.label, x: +n.x.toFixed(2), y: Y(n.row) + 11, class: 'dg-part-number' });
    const callout = (c, edge, textY, leadY) => {
      shapes.push({ path: `M${+c.cx.toFixed(2)} ${edge}L${+c.x.toFixed(2)} ${leadY}`, class: 'dg-tape-lead' });
      shapes.push({ text: c.label, x: +(c.x - (c.label.length * SMALL) / 2).toFixed(2), y: textY, class: 'dg-part-number' });
    };
    for (const c of r.above) callout(c, top, y + 9, y + 11);
    for (const c of r.below) callout(c, bottom, bottom + CALLOUT_H - 1, bottom + 4);
    y += ribbonHeight(r);
    if (withKey(spec)) {
      y += 8;
      s.parts.forEach((p, j) => {
        shapes.push({ rect: [PAD, y + 3, 11, 11, 2], class: fill(p.role) });
        shapes.push({ text: `${j + 1}  ${p.label}`, x: PAD + 18, y: y + 13, class: 'dg-small dg-key' });
        shapes.push({ text: sized(p.length, spec.unit), x: width - PAD, y: y + 13, class: 'dg-small', end: true });
        y += KEY_H;
      });
    }
    y += STRING_GAP;
  }
  return shapes;
}

/** One parameter set of an anatomy as a tape figure, with its caption.
    `data` is what the page carries (scripts/lib/map-render.mjs):
      { name, unit, perRow,
        strings: [ { label, parts: [ [label, role or ""] ] } ],
        sets: [ [set name, [ [length of each part] per string ] ] ] } */
export function anatomyFigure(data, index) {
  const [set, lengths] = data.sets[index];
  const unit = (n) => sized(n, data.unit);
  const strings = data.strings.map((s, k) => ({
    label: s.label,
    parts: s.parts.map(([label, role], j) => ({ label, length: lengths[k][j], ...(role ? { role } : {}) })),
  }));
  const sum = (s) => s.parts.reduce((n, p) => n + p.length, 0);
  return {
    set,
    caption: `${set}, to scale: one row is ${unit(data.perRow)}.`,
    spec: {
      type: 'tape',
      title: `${data.name}, ${set}: ${strings.map((s) => `${s.label.toLowerCase()} ${unit(sum(s))}`).join(', ')}`,
      description: `${strings.map((s) => `${s.label}, ${unit(sum(s))}: ${s.parts.map((p) => `${p.label} ${unit(p.length)}`).join(', ')}.`).join(' ')} Drawn to one scale, ${unit(data.perRow)} to a row.`,
      unit: data.unit,
      perRow: data.perRow,
      strings,
    },
  };
}
