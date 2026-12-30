/* Shared by every figure type: roles, text-width estimates, number and
   string checks, and the SVG frame. A figure type is a module exporting
   check(spec, where) → [problems], size(spec) → { width, height } and
   draw(spec, id) → SVG body (inside the frame). */

import { escapeHtml } from '../markup.mjs';

export const esc = escapeHtml;

/** Roles carry meaning and are named in the legend under each figure. */
export const ROLES = ['secret', 'public', 'hash', 'proof', 'neutral'];
export const ROLE_LABELS = {
  secret: 'secret',
  public: 'public',
  hash: 'hashing and randomness',
  proof: 'checks',
};

/* Average glyph advances in the system UI font at the sizes the stylesheet
   sets. The build's estimate is the fast first check; the browser probe
   measures the real text (scripts/smoke.mjs). */
export const PX = { title: 8.2, text: 7.6, small: 6.6, mono: 7.3 };
/* Other scripts run wider or narrower than Latin at the same size: a Chinese
   character fills a square, a combining mark takes no room of its own. The
   factor is against the Latin average. */
const SCRIPTS = [
  [/^[\p{Mn}\u2066\u2069]$/u, 0],
  [/^[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFF60]$/, 1.85],
  [/^\p{Script=Devanagari}$/u, 1.1],
];
const advance = (c) => (c < '\u0300' ? 1 : SCRIPTS.find(([re]) => re.test(c))?.[1] ?? 1);
/** A text's length in average Latin characters. */
export const textLength = (s) => [...String(s)].reduce((n, c) => n + advance(c), 0);
export const textWidth = (s, kind = 'small') => textLength(s) * PX[kind];

export const MAX_WIDTH = 1600;
export const MAX_HEIGHT = 2000;

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
export const isText = (v, max = 120) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
export const isId = (v) => typeof v === 'string' && /^[a-z][\w-]*$/.test(v);

export function checkRole(role, at, errors) {
  if (role !== undefined && !ROLES.includes(role)) errors.push(`${at}: role must be one of ${ROLES.join(', ')}`);
}

/** Classes for a box of a role: its stroke, and the thicker outline. */
export const boxRole = (role) => (role && role !== 'neutral' ? ` dg-${role} dg-thick` : '');
export const textRole = (role) => (role && role !== 'neutral' ? ` dg-${role}-text` : '');

/** The roles a spec uses anywhere, in legend order. */
export function rolesUsed(spec) {
  const found = new Set();
  const visit = (v) => {
    if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (k === 'role' && typeof x === 'string') found.add(x);
        else if (k === 'roles' && x && typeof x === 'object') Object.values(x).forEach((r) => found.add(r)); // tree: node → role
        else visit(x);
      }
    }
  };
  visit(spec);
  return ROLES.filter((r) => r !== 'neutral' && found.has(r));
}

/* Arrowheads are defined once a page, in the sheet the page shell writes
   (render.mjs `sheet`), and every figure refers to them: HEAD scales with
   the line's width, HEAD_SMALL is a fixed 8 pixels for a scene's short
   arrows. */
export const HEAD = 'dg-head';
export const HEAD_SMALL = 'dg-head-s';
export const MARKERS = {
  [HEAD]: `<marker id="${HEAD}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="dg-arrow-head" d="M0 0 10 5 0 10z"/></marker>`,
  [HEAD_SMALL]: `<marker id="${HEAD_SMALL}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path class="dg-arrow-head" d="M0 0 10 5 0 10z"/></marker>`,
};

/** A text line centred at (x, y). */
export const centred = (x, y, text, cls = 'dg-small') => `<text class="${cls}" x="${x}" y="${y}" text-anchor="middle">${esc(text)}</text>`;
