/* The tape figure's layout, with no DOM: byte (or bit) strings drawn to one
   scale as ribbons that wrap. The build draws a tape from these shapes
   (scripts/lib/figures/tape.mjs) and so does the page, when a reader picks
   another parameter set in a scheme's anatomy (js/anatomy.js): one layout,
   so the drawing the script makes is the one the build would have made. */

export const PAD = 8;
const ROW_H = 14;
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

export function tapeSize(spec) {
  const height = spec.strings.reduce((h, s) => h + HEAD_H + rowsOf(s, spec.perRow) * ROW_H + (withKey(spec) ? 8 + s.parts.length * KEY_H : 0), 0)
    + STRING_GAP * (spec.strings.length - 1);
  return { width: widthOf(spec), height: PAD + height + PAD };
}

/** The tape as shapes, in drawing order:
      { path: d, class }                       a part of a ribbon
      { rect: [x, y, width, height, rx], class }  a part's swatch in the key
      { text, x, y, class, end? }              text; `end` anchors it at its end */
export function tapeShapes(spec) {
  const width = widthOf(spec);
  const inner = width - 2 * PAD;
  const px = inner / spec.perRow;
  const shapes = [];
  let y = PAD;
  for (const s of spec.strings) {
    shapes.push({ text: s.label, x: PAD, y: y + 15, class: 'dg-title' });
    shapes.push({ text: sized(total(s), spec.unit), x: width - PAD, y: y + 15, class: 'dg-small', end: true });
    y += HEAD_H;
    const top = y;
    const X = (u) => +(PAD + u * px).toFixed(2);
    const Y = (row) => top + row * ROW_H;
    const L = PAD;
    const R = PAD + inner;
    let offset = 0;
    const numbers = [];
    s.parts.forEach((p, j) => {
      const a = offset;
      const b = offset + p.length;
      offset = b;
      const r0 = Math.floor(a / spec.perRow);
      const r1 = Math.floor((b - 1) / spec.perRow);
      const xa = X(a - r0 * spec.perRow);
      const xb = X(b - r1 * spec.perRow);
      const d = r0 === r1
        ? `M${xa} ${Y(r0)}H${xb}V${Y(r0 + 1)}H${xa}z`
        : `M${xa} ${Y(r0)}H${R}V${Y(r1)}H${xb}V${Y(r1 + 1)}H${L}V${Y(r0 + 1)}H${xa}z`;
      shapes.push({ path: d, class: fill(p.role) });
      // The part's number, where a run of it is wide enough: its first
      // row, else the start of its second.
      const label = String(j + 1);
      const need = label.length * SMALL + 8;
      const first = (r0 === r1 ? xb : R) - xa;
      if (first >= need) numbers.push([xa + 4, Y(r0) + 11, label]);
      else if (r1 > r0 && (r1 > r0 + 1 ? inner : xb - L) >= need) numbers.push([L + 4, Y(r0 + 1) + 11, label]);
    });
    for (const [nx, ny, label] of numbers) shapes.push({ text: label, x: +nx.toFixed(2), y: ny, class: 'dg-part-number' });
    y += rowsOf(s, spec.perRow) * ROW_H;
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
