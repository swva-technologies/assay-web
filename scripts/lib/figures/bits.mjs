/* bits: a bit or byte string as labelled fields, drawn to scale (encodings,
   .rsp fields, the blocks of a regular vector).

   { "type": "bits", "title", "description",
     "unit": "bit" | "byte",
     "scale": 8,                   // pixels per unit (1 to 64)
     "fields": [ { "label": "salt", "length": 32, "value": "a1b2…", "role": "hash",
                   "size": "λ/4 bytes" } ] }   // size: shown instead of the length

   Each field is as wide as its length times the scale, so widths compare
   honestly; a label that does not fit its field is an error, not a squeeze.
   Offsets are marked under each boundary. */

import { esc, isInt, isText, checkRole, textWidth, boxRole, textRole, centred, MAX_WIDTH } from './common.mjs';

const PAD = 16;
const BOX_H = 64;

const sizeText = (f, unit) => f.size ?? `${f.length} ${unit}${f.length === 1 ? '' : 's'}`;

export function check(spec, where) {
  const errors = [];
  if (spec.unit !== 'bit' && spec.unit !== 'byte') errors.push(`${where}: unit must be "bit" or "byte"`);
  if (!isInt(spec.scale, 1, 64)) errors.push(`${where}: scale must be a whole number of pixels per unit, 1 to 64`);
  if (!Array.isArray(spec.fields) || spec.fields.length === 0 || spec.fields.length > 24) return [...errors, `${where}: fields must list 1 to 24 fields`];
  for (const [i, f] of spec.fields.entries()) {
    const at = `${where}.fields[${i}]`;
    if (!isInt(f.length, 1, 1 << 20)) { errors.push(`${at}: length must be a positive whole number`); continue; }
    if (!isText(f.label, 40)) errors.push(`${at}: label is required (at most 40 characters)`);
    if (f.value !== undefined && !isText(f.value, 40)) errors.push(`${at}: value is a string of at most 40 characters`);
    if (f.size !== undefined && !isText(f.size, 40)) errors.push(`${at}: size is a string of at most 40 characters`);
    checkRole(f.role, at, errors);
    if (errors.length || !isInt(spec.scale, 1, 64)) continue;
    const w = f.length * spec.scale;
    const widest = Math.max(textWidth(f.label, 'text'), f.value ? textWidth(f.value, 'mono') : 0, textWidth(sizeText(f, spec.unit)));
    if (widest > w - 8) errors.push(`${at}: "${f.label}" needs ${Math.ceil(widest + 8)}px but the field is ${w}px; raise the scale or shorten the text`);
  }
  if (errors.length) return errors;
  const { width } = size(spec);
  if (width > MAX_WIDTH) errors.push(`${where}: the figure would be ${width}px wide; lower the scale or split the string`);
  return errors;
}

export function size(spec) {
  const total = spec.fields.reduce((n, f) => n + f.length, 0);
  const lastOffset = textWidth(String(total)) / 2;
  return { width: Math.ceil(2 * PAD + total * spec.scale + lastOffset), height: PAD + BOX_H + 26 + PAD };
}

export function draw(spec) {
  const parts = [];
  let offset = 0;
  const x = (o) => PAD + o * spec.scale;
  for (const f of spec.fields) {
    const x0 = x(offset);
    const w = f.length * spec.scale;
    const cx = x0 + w / 2;
    parts.push(`<g class="dg-node"><rect class="dg-box${boxRole(f.role)}" x="${x0}" y="${PAD}" width="${w}" height="${BOX_H}" rx="3"/>`);
    parts.push(`<text class="dg-step${textRole(f.role)}" x="${cx}" y="${PAD + 20}" text-anchor="middle">${esc(f.label)}</text>`);
    if (f.value) parts.push(`<text class="dg-mono" x="${cx}" y="${PAD + 38}" text-anchor="middle">${esc(f.value)}</text>`);
    parts.push(centred(cx, PAD + (f.value ? 56 : 44), sizeText(f, spec.unit)));
    parts.push('</g>');
    parts.push(centred(x0, PAD + BOX_H + 18, String(offset)));
    offset += f.length;
  }
  parts.push(centred(x(offset), PAD + BOX_H + 18, String(offset)));
  return parts.join('\n');
}
