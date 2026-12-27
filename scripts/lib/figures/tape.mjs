/* tape: one or more byte (or bit) strings drawn to one scale, each as a
   ribbon that wraps like text, so a 32-byte key and a 4,000-byte signature
   can be compared honestly on a phone (what a key and a signature are made
   of). Every string uses the same number of units per row.

   { "type": "tape", "title", "description",
     "unit": "byte" | "bit",
     "perRow": 512,                  // units in one full row (8 to 8192)
     "width": 280,                   // optional, 240 to 720
     "key": true,                    // optional: false leaves the key to the page
     "strings": [ { "label": "Public key",
                    "parts": [ { "label": "input x", "length": 16, "role": "public" } ] } ] }

   Parts are numbered from 1 within their string; a number is written on its
   part where the part is wide enough, and the key under each ribbon lists
   every part with its size. */

import { esc, isInt, isText, checkRole, textWidth, MAX_HEIGHT } from './common.mjs';

const PAD = 8;
const ROW_H = 14;
const HEAD_H = 22;
const KEY_H = 18;
const STRING_GAP = 16;
const DEFAULT_WIDTH = 280;

const widthOf = (spec) => spec.width ?? DEFAULT_WIDTH;
const total = (s) => s.parts.reduce((n, p) => n + p.length, 0);
/** 4066 → "4,066". */
export const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const sized = (n, unit) => `${grouped(n)} ${unit}${n === 1 ? '' : 's'}`;
const rowsOf = (s, perRow) => Math.ceil(total(s) / perRow);
const withKey = (spec) => spec.key !== false;

export function check(spec, where) {
  const errors = [];
  if (spec.unit !== 'bit' && spec.unit !== 'byte') errors.push(`${where}: unit must be "bit" or "byte"`);
  if (!isInt(spec.perRow, 8, 8192)) errors.push(`${where}: perRow must be a whole number of units, 8 to 8192`);
  if (spec.width !== undefined && !isInt(spec.width, 240, 720)) errors.push(`${where}: width must be a whole number from 240 to 720`);
  if (spec.key !== undefined && typeof spec.key !== 'boolean') errors.push(`${where}: key is true or false`);
  if (!Array.isArray(spec.strings) || spec.strings.length === 0 || spec.strings.length > 4) return [...errors, `${where}: strings must list 1 to 4 strings`];
  for (const [i, s] of spec.strings.entries()) {
    const at = `${where}.strings[${i}]`;
    if (!isText(s?.label, 30)) errors.push(`${at}: label is required (at most 30 characters)`);
    if (!Array.isArray(s?.parts) || s.parts.length === 0 || s.parts.length > 16) { errors.push(`${at}: parts must list 1 to 16 parts`); continue; }
    for (const [j, p] of s.parts.entries()) {
      const pat = `${at}.parts[${j}]`;
      if (!isInt(p?.length, 1, 1 << 24)) errors.push(`${pat}: length must be a positive whole number`);
      if (!isText(p?.label, 40)) errors.push(`${pat}: label is required (at most 40 characters)`);
      checkRole(p?.role, pat, errors);
    }
  }
  if (errors.length) return errors;
  const inner = widthOf(spec) - 2 * PAD;
  for (const [i, s] of spec.strings.entries()) {
    const at = `${where}.strings[${i}]`;
    if (textWidth(s.label, 'title') + textWidth(sized(total(s), spec.unit)) > inner - 8) errors.push(`${at}: "${s.label}" and its size do not fit one line`);
    if (withKey(spec)) {
      for (const [j, p] of s.parts.entries()) {
        const need = 18 + textWidth(`${j + 1}  ${p.label}`) + 10 + textWidth(sized(p.length, spec.unit));
        if (need > inner) errors.push(`${at}.parts[${j}]: "${p.label}" needs ${Math.ceil(need)}px in the key and has ${inner}px`);
      }
    }
  }
  if (!errors.length && size(spec).height > MAX_HEIGHT) errors.push(`${where}: the figure would be ${size(spec).height}px tall; raise perRow`);
  return errors;
}

export function size(spec) {
  const height = spec.strings.reduce((h, s) => h + HEAD_H + rowsOf(s, spec.perRow) * ROW_H + (withKey(spec) ? 8 + s.parts.length * KEY_H : 0), 0)
    + STRING_GAP * (spec.strings.length - 1);
  return { width: widthOf(spec), height: PAD + height + PAD };
}

const fillClass = (role) => `dg-part${role && role !== 'neutral' ? ` dg-${role} dg-tint-${role}` : ''}`;

export function draw(spec) {
  const width = widthOf(spec);
  const inner = width - 2 * PAD;
  const px = inner / spec.perRow;
  const parts = [];
  let y = PAD;
  for (const s of spec.strings) {
    parts.push(`<text class="dg-title" x="${PAD}" y="${y + 15}">${esc(s.label)}</text>`);
    parts.push(`<text class="dg-small" x="${width - PAD}" y="${y + 15}" text-anchor="end">${esc(sized(total(s), spec.unit))}</text>`);
    y += HEAD_H;
    const top = y;
    const X = (u) => +(PAD + u * px).toFixed(2);
    const Y = (row) => top + row * ROW_H;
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
      const L = PAD;
      const R = PAD + inner;
      const d = r0 === r1
        ? `M${xa} ${Y(r0)}H${xb}V${Y(r0 + 1)}H${xa}z`
        : `M${xa} ${Y(r0)}H${R}V${Y(r1)}H${xb}V${Y(r1 + 1)}H${L}V${Y(r0 + 1)}H${xa}z`;
      parts.push(`<path class="${fillClass(p.role)}" d="${d}"/>`);
      // The part's number, where a run of it is wide enough: its first
      // row, else the start of its second.
      const label = String(j + 1);
      const need = textWidth(label) + 8;
      const first = (r0 === r1 ? xb : R) - xa;
      if (first >= need) numbers.push([xa + 4, Y(r0) + 11, label]);
      else if (r1 > r0 && (r1 > r0 + 1 ? inner : xb - L) >= need) numbers.push([L + 4, Y(r0 + 1) + 11, label]);
    });
    for (const [nx, ny, label] of numbers) parts.push(`<text class="dg-part-number" x="${+nx.toFixed(2)}" y="${ny}">${esc(label)}</text>`);
    y += rowsOf(s, spec.perRow) * ROW_H;
    if (withKey(spec)) {
      y += 8;
      s.parts.forEach((p, j) => {
        parts.push(`<rect class="${fillClass(p.role)}" x="${PAD}" y="${y + 3}" width="11" height="11" rx="2"/>`);
        parts.push(`<text class="dg-small dg-key" x="${PAD + 18}" y="${y + 13}">${esc(`${j + 1}  ${p.label}`)}</text>`);
        parts.push(`<text class="dg-small" x="${width - PAD}" y="${y + 13}" text-anchor="end">${esc(sized(p.length, spec.unit))}</text>`);
        y += KEY_H;
      });
    }
    y += STRING_GAP;
  }
  return parts.join('\n');
}
