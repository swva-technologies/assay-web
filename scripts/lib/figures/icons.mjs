/* The icons a scene may name. Each is drawn on a 24 × 24 grid with one
   stroke width, so they read as one set; a figure names an icon and never
   ships a drawing of its own. `d` is stroked; `dots` are small filled
   circles [cx, cy, r]; `more` holds the few shapes a path does not say
   well. Nothing here comes from content. A page holds each icon's drawing
   once, as a symbol, and every use of it is a reference (`iconSvg`). */

const circle = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

export const ICONS = {
  // People.
  person: { d: `${circle(12, 8, 3.5)}M5 20c0-4.5 3-7 7-7s7 2.5 7 7` },
  people: { d: `${circle(8.5, 9, 3)}M2.5 19.5c0-3.8 2.6-6 6-6s6 2.2 6 6${circle(16.5, 7.5, 2.5)}M16.2 12.2c3.1 0 5.3 2 5.3 5.3` },
  // Keys and things kept or shown.
  key: { d: `${circle(7.5, 12, 4.5)}M12 12H21M17 12v3.5M20.5 12v3` },
  lock: { d: 'M7 10.5h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2.5' },
  envelope: { d: 'M4.5 6h15A1.5 1.5 0 0 1 21 7.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-10A1.5 1.5 0 0 1 4.5 6zM3.5 7L12 13.5 20.5 7', dots: [[12, 16, 1.5]] },
  'envelope-open': { d: 'M3 10v9.5h18V10M3 10l9-6.5 9 6.5M3 10l9 5.5 9-5.5' },
  document: { d: 'M6 3h8.5L19 7.5V21H6zM14.5 3v4.5H19M9 12h7M9 15.5h7' },
  stamp: { d: `${circle(12, 9.5, 5.5)}M8.8 14.1L7.5 21l4.5-2.5 4.5 2.5-1.3-6.9M9.7 9.6l1.7 1.7 3-3.2` },
  pen: { d: 'M4 20l1-4.5L16.5 4 20 7.5 8.5 19zM14.5 6L18 9.5' },
  eye: { d: `M2.5 12C5.5 6.5 18.5 6.5 21.5 12 18.5 17.5 5.5 17.5 2.5 12z${circle(12, 12, 2.8)}` },
  'eye-off': { d: `M2.5 12C5.5 6.5 18.5 6.5 21.5 12 18.5 17.5 5.5 17.5 2.5 12z${circle(12, 12, 2.8)}M4 4l16 16` },
  // Randomness, hashing and data.
  dice: { d: 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z', dots: [[8.5, 8.5, 1.2], [15.5, 8.5, 1.2], [12, 12, 1.2], [8.5, 15.5, 1.2], [15.5, 15.5, 1.2]] },
  hash: { d: 'M9 4L7.5 20M16.5 4L15 20M4.5 9H20M4 15h15.5' },
  seed: { d: 'M12 21V11M12 14c-4 0-6-2.5-6-6 4 0 6 2.5 6 6zM12 11c0-3.5 2.5-6 6-6 0 3.5-2.5 6-6 6z' },
  tree: { d: `${circle(12, 5, 2)}${circle(7, 12, 2)}${circle(17, 12, 2)}${circle(4.5, 19, 1.6)}${circle(9.5, 19, 1.6)}${circle(14.5, 19, 1.6)}${circle(19.5, 19, 1.6)}M10.8 6.6L8.2 10.4M13.2 6.6l2.6 3.8M6.3 13.9L5 17.4M7.7 13.9L9 17.4M16.3 13.9L15 17.4M17.7 13.9l1.3 3.5` },
  bits: { d: 'M7 4.3a2.2 3.2 0 0 0 0 6.4a2.2 3.2 0 0 0 0-6.4M12 4.3v6.4M17 4.3a2.2 3.2 0 0 0 0 6.4a2.2 3.2 0 0 0 0-6.4M7 13.3v6.4M12 13.3a2.2 3.2 0 0 0 0 6.4a2.2 3.2 0 0 0 0-6.4M17 13.3v6.4' },
  stack: { d: 'M5 4.5h14a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1zM5 10h14a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1zM5 15.5h14a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1z' },
  grid: { d: 'M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16' },
  // Operations.
  cipher: { d: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM7.5 9H10c2 0 2 6 4 6h2.5M7.5 15H10c2 0 2-6 4-6h2.5M15.2 7.6L16.6 9l-1.4 1.4M15.2 13.6l1.4 1.4-1.4 1.4' },
  xor: { d: `${circle(12, 12, 8.5)}M12 3.5v17M3.5 12h17` },
  sum: { d: 'M17.5 6V4.5h-11L13 12l-6.5 7.5h11V18' },
  equal: { d: 'M6 9.5h12M6 14.5h12' },
  repeat: { d: 'M19 12a7 7 0 1 1-2.1-5M19.5 4v4h-4' },
  line: { d: 'M4 4v16h16M6 17L19 6', dots: [[13.1, 11, 1.8]] },
  curve: { d: 'M4 4v16h16M5.5 16C9 4 12 20 15 12s3.5-6 4.5-6' },
  code: { d: 'M8.5 7l-5 5 5 5M15.5 7l5 5-5 5M13.5 5l-3 14' },
  flask: { d: 'M9.5 3.5h5M10.5 3.5V9L5 19a1.2 1.2 0 0 0 1 1.8h12a1.2 1.2 0 0 0 1-1.8L13.5 9V3.5M7.6 15h8.8' },
  computer: { d: 'M4.5 5h15A1.5 1.5 0 0 1 21 6.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 14.5v-8A1.5 1.5 0 0 1 4.5 5zM8 20h8M12 16v4' },
  atom: { d: `M3 12a9 3.8 0 0 0 18 0a9 3.8 0 0 0-18 0`, more: ['<path transform="rotate(60 12 12)" d="M3 12a9 3.8 0 0 0 18 0a9 3.8 0 0 0-18 0"/>', '<path transform="rotate(-60 12 12)" d="M3 12a9 3.8 0 0 0 18 0a9 3.8 0 0 0-18 0"/>'], dots: [[12, 12, 1.5]] },
  // Outcomes and claims.
  check: { d: `${circle(12, 12, 9)}M7.5 12.3l3 3 6-6.3` },
  cross: { d: `${circle(12, 12, 9)}M8.5 8.5l7 7M15.5 8.5l-7 7` },
  question: { d: `${circle(12, 12, 9)}M9.3 9.6a2.8 2.8 0 1 1 3.9 2.6c-.8.5-1.2 1-1.2 2`, dots: [[12, 17.2, 1]] },
  shield: { d: 'M12 3l7.5 3v5.5c0 4.5-3 8-7.5 9.5-4.5-1.5-7.5-5-7.5-9.5V6z' },
  mountain: { d: 'M3 19.5L9.5 7l4 7 2.5-3.5 5 9z' },
};

export const ICON_NAMES = Object.keys(ICONS);

/** An icon placed in a drawing, its top-left corner at (x, y), `size`
    pixels square: a reference to the icon's symbol, which the page defines
    once (`iconSymbol`, in the sheet the page shell writes). The stroke is
    set on the reference and inherited by the symbol's shapes. */
export function iconSvg(name, x, y, size = 24) {
  if (!Object.hasOwn(ICONS, name)) throw new Error(`no icon ${name}`);
  return `<use class="dg-icon" href="#i-${name}" x="${x}" y="${y}" width="${size}" height="${size}"/>`;
}

/** An icon's drawing, once a page: a symbol on the 24 × 24 grid. A dot is
    filled in the colour of the text around the reference. */
export function iconSymbol(name) {
  const icon = ICONS[name];
  const dots = (icon.dots ?? []).map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="currentColor" stroke="none"/>`).join('');
  return `<symbol id="i-${name}" viewBox="0 0 24 24"><path d="${icon.d}"/>${(icon.more ?? []).join('')}${dots}</symbol>`;
}
