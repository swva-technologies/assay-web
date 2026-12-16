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
export const textWidth = (s, kind = 'small') => [...String(s)].length * PX[kind];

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

/** An arrowhead marker; `id` is unique on the page. */
export const arrowMarker = (id) => `<defs><marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="dg-arrow-head" d="M0 0 10 5 0 10z"/></marker></defs>`;

/** A text line centred at (x, y). */
export const centred = (x, y, text, cls = 'dg-small') => `<text class="${cls}" x="${x}" y="${y}" text-anchor="middle">${esc(text)}</text>`;
