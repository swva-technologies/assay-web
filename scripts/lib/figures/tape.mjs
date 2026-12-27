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

   Each row of a ribbon is a line of boxes, one for each part that runs
   through it. Parts are numbered from 1 within their string; a number is
   written on its part where a box of it is wide enough, else beside the
   ribbon on a short leader when the part touches the first or the last
   row. The key under each ribbon lists every part with its size. */

import { esc, isInt, isText, checkRole, textWidth, MAX_HEIGHT } from './common.mjs';
import { PAD, DEFAULT_WIDTH, grouped, sized, tapeSize, tapeShapes } from '../../../js/lib/tape.js';

export { grouped };

const widthOf = (spec) => spec.width ?? DEFAULT_WIDTH;
const total = (s) => s.parts.reduce((n, p) => n + p.length, 0);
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

/* The layout is js/lib/tape.js, which the page also runs to draw another
   parameter set; here its shapes are written as SVG. */
export const size = tapeSize;

export function draw(spec) {
  return tapeShapes(spec).map((sh) => {
    if (sh.path) return `<path class="${sh.class}" d="${sh.path}"/>`;
    if (sh.rect) { const [x, y, w, h, rx] = sh.rect; return `<rect class="${sh.class}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`; }
    return `<text class="${sh.class}" x="${sh.x}" y="${sh.y}"${sh.end ? ' text-anchor="end"' : ''}>${esc(sh.text)}</text>`;
  }).join('\n');
}
