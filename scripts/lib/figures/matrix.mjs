/* matrix: a grid of short entries, with regions outlined by role and
   brackets naming column or row ranges (generator matrices, systematic form,
   parity checks). The layout is computed from the entries.

   { "type": "matrix", "title", "description",
     "rows": [ ["1", "0", "a"], ["0", "1", "b"] ],     // equal lengths; "" for blank
     "rowLabels": ["r1", "r2"], "colLabels": ["c1", "c2", "c3"],   // optional
     "regions": [ { "rows": [0, 1], "cols": [0, 1], "role": "public" } ],  // inclusive ranges
     "brackets": [ { "cols": [0, 1], "label": "I_k" }, { "rows": [0, 1], "label": "k rows" } ] }

   Column brackets are drawn under the matrix, row brackets to its right. */

import { esc, isInt, isText, checkRole, textWidth, centred, MAX_WIDTH, MAX_HEIGHT } from './common.mjs';

const PAD = 14;
const MIN_CELL = 30;
const MIN_CELL_WIDE = 26;   // from eight columns on, so that eight and a short row label fit a 320-pixel phone
const CELL_H = 30;
const BRACKET = 34;   // depth of one bracket band

const range = (r, n) => Array.isArray(r) && r.length === 2 && isInt(r[0], 0, n - 1) && isInt(r[1], r[0], n - 1);

function geometry(spec) {
  const nr = spec.rows.length;
  const nc = spec.rows[0].length;
  const cell = Math.ceil(Math.max(nc >= 8 ? MIN_CELL_WIDE : MIN_CELL, ...spec.rows.flat().map((t) => textWidth(t, 'mono') + 12), ...(spec.colLabels ?? []).map((t) => textWidth(t) + 8)));
  const left = PAD + (spec.rowLabels ? Math.ceil(Math.max(...spec.rowLabels.map((t) => textWidth(t))) + 10) : 0);
  const top = PAD + (spec.colLabels ? 22 : 0);
  // Column brackets share a band unless their spans (with their labels)
  // overlap; each takes the first band where it fits.
  const bands = [];
  const colBrackets = (spec.brackets ?? []).filter((b) => b.cols).map((b) => {
    const [a, e] = [b.cols[0], b.cols[1] + 1];
    let k = bands.findIndex((band) => band.every(([p, q]) => e <= p || q <= a));
    if (k < 0) { k = bands.length; bands.push([]); }
    bands[k].push([a, e]);
    return { ...b, band: k };
  });
  const rowBrackets = (spec.brackets ?? []).filter((b) => b.rows);
  const right = rowBrackets.length ? Math.ceil(Math.max(...rowBrackets.map((b) => textWidth(b.label))) + 24) : 0;
  return {
    nr, nc, cell, left, top,
    width: left + nc * cell + right + PAD,
    height: top + nr * CELL_H + bands.length * BRACKET + PAD,
    colBrackets, rowBrackets,
  };
}

export function check(spec, where) {
  const errors = [];
  const rows = spec.rows;
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 24 || !rows.every((r) => Array.isArray(r) && r.length === rows[0].length)) {
    return [`${where}: rows must be 1 to 24 rows of equal length`];
  }
  if (rows[0].length < 1 || rows[0].length > 32) return [`${where}: a row has 1 to 32 entries`];
  if (!rows.flat().every((t) => typeof t === 'string' && t.length <= 8)) errors.push(`${where}: an entry is a string of at most 8 characters`);
  const nr = rows.length;
  const nc = rows[0].length;
  if (spec.rowLabels !== undefined && (!Array.isArray(spec.rowLabels) || spec.rowLabels.length !== nr || !spec.rowLabels.every((t) => typeof t === 'string' && t.length <= 16))) errors.push(`${where}: rowLabels has one string (≤ 16 characters) per row`);
  if (spec.colLabels !== undefined && (!Array.isArray(spec.colLabels) || spec.colLabels.length !== nc || !spec.colLabels.every((t) => typeof t === 'string' && t.length <= 8))) errors.push(`${where}: colLabels has one string (≤ 8 characters) per column`);
  for (const [i, r] of (spec.regions ?? []).entries()) {
    const at = `${where}.regions[${i}]`;
    if (!range(r.rows, nr) || !range(r.cols, nc)) errors.push(`${at}: rows and cols are inclusive [first, last] ranges inside the matrix`);
    checkRole(r.role, at, errors);
  }
  for (const [i, b] of (spec.brackets ?? []).entries()) {
    const at = `${where}.brackets[${i}]`;
    if ((b.cols === undefined) === (b.rows === undefined)) { errors.push(`${at}: a bracket spans "cols" or "rows"`); continue; }
    if (b.cols !== undefined && !range(b.cols, nc)) errors.push(`${at}: cols is an inclusive range inside the matrix`);
    if (b.rows !== undefined && !range(b.rows, nr)) errors.push(`${at}: rows is an inclusive range inside the matrix`);
    if (!isText(b.label, 40)) errors.push(`${at}: label is required (at most 40 characters)`);
  }
  if (errors.length) return errors;
  const g = geometry(spec);
  // Brackets in one band name disjoint columns, and a label stays within
  // its columns, so labels in a band never meet.
  for (const b of g.colBrackets) {
    if (textWidth(b.label) > (b.cols[1] - b.cols[0] + 1) * g.cell - 4) errors.push(`${where}: bracket "${b.label}" is wider than the columns it names`);
  }
  // Row brackets share one band to the right, so they must not overlap.
  const rowSpans = g.rowBrackets.map((b) => b.rows).sort((p, q) => p[0] - q[0]);
  for (let i = 1; i < rowSpans.length; i += 1) if (rowSpans[i][0] <= rowSpans[i - 1][1]) errors.push(`${where}: row brackets overlap`);
  if (g.width > MAX_WIDTH || g.height > MAX_HEIGHT) errors.push(`${where}: the figure would be ${g.width}×${g.height}`);
  return errors;
}

export const size = (spec) => { const g = geometry(spec); return { width: g.width, height: g.height }; };

export function draw(spec) {
  const g = geometry(spec);
  const x = (c) => g.left + c * g.cell;
  const y = (r) => g.top + r * CELL_H;
  const parts = [];
  for (const r of spec.regions ?? []) {
    const role = r.role && r.role !== 'neutral' ? ` dg-${r.role}` : '';
    parts.push(`<rect class="dg-region${role}" x="${x(r.cols[0]) + 1}" y="${y(r.rows[0]) + 1}" width="${(r.cols[1] - r.cols[0] + 1) * g.cell - 2}" height="${(r.rows[1] - r.rows[0] + 1) * CELL_H - 2}" rx="4"/>`);
  }
  // Square brackets of the matrix itself.
  const x0 = x(0) - 2;
  const x1 = x(g.nc) + 2;
  const y0 = y(0);
  const y1 = y(g.nr);
  parts.push(`<path class="dg-matrix-bracket" d="M${x0 + 6} ${y0}H${x0}V${y1}H${x0 + 6}M${x1 - 6} ${y0}H${x1}V${y1}H${x1 - 6}"/>`);
  (spec.colLabels ?? []).forEach((t, c) => parts.push(centred(x(c) + g.cell / 2, g.top - 8, t)));
  (spec.rowLabels ?? []).forEach((t, r) => parts.push(`<text class="dg-small" x="${g.left - 10}" y="${y(r) + 20}" text-anchor="end">${esc(t)}</text>`));
  spec.rows.forEach((row, r) => row.forEach((t, c) => {
    if (t !== '') parts.push(`<text class="dg-mono dg-cell" x="${x(c) + g.cell / 2}" y="${y(r) + 20}" text-anchor="middle">${esc(t)}</text>`);
  }));
  g.colBrackets.forEach((b) => {
    const by = y1 + 8 + b.band * BRACKET;
    const a = x(b.cols[0]) + 3;
    const e = x(b.cols[1] + 1) - 3;
    parts.push(`<path class="dg-brace" d="M${a} ${by}V${by + 6}H${e}V${by}"/>`);
    parts.push(centred((a + e) / 2, by + 22, b.label));
  });
  g.rowBrackets.forEach((b) => {
    const bx = x1 + 8;
    const a = y(b.rows[0]) + 3;
    const e = y(b.rows[1] + 1) - 3;
    parts.push(`<path class="dg-brace" d="M${bx} ${a}H${bx + 6}V${e}H${bx}"/>`);
    parts.push(`<text class="dg-small" x="${bx + 12}" y="${(a + e) / 2 + 4}">${esc(b.label)}</text>`);
  });
  return parts.join('\n');
}
