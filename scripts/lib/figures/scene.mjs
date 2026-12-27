/* scene: who holds what, what is done to it and what travels, drawn with
   icons and read from top to bottom (a step of a scheme's story, a block's
   mechanism: data in, a transformation, data out). The layout is computed,
   and by default the figure is 280 pixels wide, so it fits a 320-pixel
   phone at 1:1.

   { "type": "scene", "title", "description",
     "width": 280,                           // optional, 240 to 720
     "columns": [ { "id": "signer", "label": "Signer", "role": "secret" } ],  // optional: 2 or 3 parties
     "rows": [
       { "items": [ { "at": "signer", "icon": "key", "label": "secret key", "sub": "k", "role": "secret" } ] },
       { "step": { "at": "signer", "label": "encrypt x with k", "lines": ["…"], "icon": "cipher", "role": "hash" } },
       { "send": { "from": "signer", "to": "anyone", "label": "public key", "sub": "(x, y)", "icon": "lock", "role": "public" } }
     ] }

   A row is things held (`items`: each an `icon` from the site's set, or a
   `glyph` of up to three characters, with a label), one operation (`step`,
   on one column or across all of them) or something that travels between
   two columns (`send`). Between two rows an arrow is drawn down each column
   both rows touch; "flow": false on a row leaves it out. Without `columns`
   the scene is one column and has no `send`. */

import { esc, isId, isInt, isText, checkRole, textWidth, boxRole, centred } from './common.mjs';
import { ICONS, ICON_NAMES, iconSvg } from './icons.mjs';

const PAD = 8;
const HEAD = 26;
const GAP = 22;
const TILE = 40;
const LABEL = 7; // 12px semibold
const DEFAULT_WIDTH = 280;

const widthOf = (spec) => spec.width ?? DEFAULT_WIDTH;
const columnsOf = (spec) => (Array.isArray(spec.columns) && spec.columns.length ? spec.columns : [{ id: null }]);
const kindOf = (row) => ['items', 'step', 'send'].filter((k) => row && row[k] !== undefined);

function geometry(spec) {
  const cols = columnsOf(spec);
  const colW = (widthOf(spec) - 2 * PAD) / cols.length;
  const index = (id) => (cols.length === 1 ? 0 : cols.findIndex((c) => c.id === id));
  const x0 = (i) => PAD + i * colW;
  return { cols, colW, index, x0, cx: (i) => x0(i) + colW / 2, headed: cols.length > 1 };
}

/** The columns a row takes its input in and gives its output in. */
function touches(row, g) {
  const all = g.cols.map((_, i) => i);
  if (row.items) { const at = [...new Set(row.items.map((it) => g.index(it.at)))]; return { in: at, out: at }; }
  if (row.step) { const at = row.step.at === undefined ? all : [g.index(row.step.at)]; return { in: at, out: at }; }
  return { in: [g.index(row.send.from)], out: [g.index(row.send.to)] };
}

const hasTile = (x) => x.icon !== undefined || x.glyph !== undefined;

function rowHeight(row) {
  if (row.items) return TILE + 18 + (row.items.some((it) => it.sub) ? 15 : 0);
  if (row.step) return Math.max(row.step.icon ? 40 : 0, 28 + (row.step.lines?.length ?? 0) * 16);
  return (hasTile(row.send) ? 36 : 0) + 16 + (row.send.sub ? 15 : 0) + 12;
}

function checkTile(x, at, errors) {
  if (x.icon !== undefined && x.glyph !== undefined) errors.push(`${at}: give an icon or a glyph, not both`);
  if (x.icon !== undefined && !Object.hasOwn(ICONS, x.icon)) errors.push(`${at}: icon must be one of ${ICON_NAMES.join(', ')}`);
  if (x.glyph !== undefined && !(isText(x.glyph, 3) && [...x.glyph].length <= 3)) errors.push(`${at}: glyph is 1 to 3 characters`);
}

export function check(spec, where) {
  const errors = [];
  if (spec.width !== undefined && !isInt(spec.width, 240, 720)) errors.push(`${where}: width must be a whole number from 240 to 720`);
  const ids = new Set();
  if (spec.columns !== undefined) {
    if (!Array.isArray(spec.columns) || spec.columns.length < 2 || spec.columns.length > 3) return [...errors, `${where}: columns lists 2 or 3 parties (leave it out for one column)`];
    for (const [i, c] of spec.columns.entries()) {
      const at = `${where}.columns[${i}]`;
      if (!isId(c?.id)) errors.push(`${at}: id must match [a-z][\\w-]*`);
      else if (ids.has(c.id)) errors.push(`${at}: duplicate id ${c.id}`);
      ids.add(c?.id);
      if (!isText(c?.label, 30)) errors.push(`${at}: label is required (at most 30 characters)`);
      checkRole(c?.role, at, errors);
    }
  }
  if (!Array.isArray(spec.rows) || spec.rows.length === 0 || spec.rows.length > 16) return [...errors, `${where}: rows must list 1 to 16 rows`];
  if (errors.length) return errors;
  const g = geometry(spec);
  const column = (id, at) => {
    if (!g.headed) { if (id !== undefined) errors.push(`${at}: a scene without columns names none`); return true; }
    if (!ids.has(id)) { errors.push(`${at}: names no column`); return false; }
    return true;
  };
  for (const [i, row] of spec.rows.entries()) {
    const at = `${where}.rows[${i}]`;
    const kinds = kindOf(row);
    if (kinds.length !== 1) { errors.push(`${at}: a row is one of items, step or send`); continue; }
    if (row.flow !== undefined && typeof row.flow !== 'boolean') errors.push(`${at}: flow is true or false`);
    if (row.items) {
      if (!Array.isArray(row.items) || row.items.length === 0 || row.items.length > 6) { errors.push(`${at}: items lists 1 to 6 things`); continue; }
      const perColumn = new Map();
      for (const [j, it] of row.items.entries()) {
        const iat = `${at}.items[${j}]`;
        if (!it || typeof it !== 'object') { errors.push(`${iat}: an item is an object`); continue; }
        if (!column(it.at, iat)) continue;
        if (!hasTile(it)) errors.push(`${iat}: an item has an icon or a glyph`);
        checkTile(it, iat, errors);
        if (!isText(it.label, 40)) errors.push(`${iat}: label is required (at most 40 characters)`);
        if (it.sub !== undefined && !isText(it.sub, 40)) errors.push(`${iat}: sub is a string of at most 40 characters`);
        checkRole(it.role, iat, errors);
        const k = g.index(it.at);
        perColumn.set(k, [...(perColumn.get(k) ?? []), [iat, it]]);
      }
      for (const group of perColumn.values()) {
        const cell = g.colW / group.length;
        if (cell < 56) errors.push(`${at}: ${group.length} items leave ${Math.floor(cell)}px each; a column holds fewer, or the scene is wider`);
        for (const [iat, it] of group) {
          for (const [text, per] of [[it.label, LABEL], [it.sub, undefined]]) {
            if (typeof text !== 'string') continue;
            const need = per ? [...text].length * per : textWidth(text);
            if (need > cell - 4) errors.push(`${iat}: "${text}" needs ${Math.ceil(need + 4)}px and has ${Math.floor(cell)}px; shorten it, or widen the scene`);
          }
        }
      }
    } else if (row.step) {
      const s = row.step;
      if (!s || typeof s !== 'object') { errors.push(`${at}: step is an object`); continue; }
      if (s.at !== undefined && !column(s.at, at)) continue;
      if (!isText(s.label, 60)) errors.push(`${at}: step.label is required (at most 60 characters)`);
      if (s.lines !== undefined && (!Array.isArray(s.lines) || s.lines.length > 4 || !s.lines.every((l) => isText(l, 60)))) { errors.push(`${at}: step.lines is at most 4 strings`); continue; }
      if (s.glyph !== undefined) errors.push(`${at}: a step takes an icon, not a glyph`);
      checkTile(s, at, errors);
      checkRole(s.role, at, errors);
      const inner = (s.at === undefined ? widthOf(spec) - 2 * PAD : g.colW) - 8 - 16 - (s.icon ? 32 : 0);
      if (typeof s.label === 'string' && textWidth(s.label, 'text') > inner) errors.push(`${at}: "${s.label}" is too wide for its box (${Math.floor(inner)}px)`);
      for (const l of s.lines ?? []) if (textWidth(l) > inner) errors.push(`${at}: "${l}" is too wide for its box (${Math.floor(inner)}px)`);
    } else {
      const s = row.send;
      if (!s || typeof s !== 'object') { errors.push(`${at}: send is an object`); continue; }
      if (!g.headed) { errors.push(`${at}: send needs columns to travel between`); continue; }
      if (!ids.has(s.from) || !ids.has(s.to) || s.from === s.to) { errors.push(`${at}: send goes "from" one column "to" another`); continue; }
      if (!isText(s.label, 60)) errors.push(`${at}: send.label is required (at most 60 characters)`);
      if (s.sub !== undefined && !isText(s.sub, 60)) errors.push(`${at}: send.sub is a string of at most 60 characters`);
      if (s.dashed !== undefined && typeof s.dashed !== 'boolean') errors.push(`${at}: dashed is true or false`);
      checkTile(s, at, errors);
      checkRole(s.role, at, errors);
      const mid = (g.cx(g.index(s.from)) + g.cx(g.index(s.to))) / 2;
      const room = 2 * Math.min(mid - PAD, widthOf(spec) - PAD - mid);
      for (const [text, per] of [[s.label, LABEL], [s.sub, undefined]]) {
        if (typeof text !== 'string') continue;
        const need = per ? [...text].length * per : textWidth(text);
        if (need > room) errors.push(`${at}: "${text}" needs ${Math.ceil(need)}px and has ${Math.floor(room)}px`);
      }
    }
  }
  if (g.headed) for (const [i, c] of spec.columns.entries()) if (textWidth(c.label, 'title') > g.colW - 8) errors.push(`${where}.columns[${i}]: "${c.label}" is too wide for its column`);
  return errors;
}

export function size(spec) {
  const g = geometry(spec);
  const rows = spec.rows.reduce((h, row) => h + rowHeight(row), 0) + GAP * (spec.rows.length - 1);
  return { width: widthOf(spec), height: PAD + (g.headed ? HEAD + 10 : 0) + rows + PAD + (g.headed ? 4 : 0) };
}

const tileClass = (role) => `dg-tile${role && role !== 'neutral' ? ` dg-${role} dg-tint-${role}` : ''}`;

function tile(x, cx, y, sizePx, role) {
  const inner = x.icon !== undefined
    ? iconSvg(x.icon, cx - 12, y + (sizePx - 24) / 2)
    : `<text class="dg-glyph" x="${cx}" y="${y + sizePx / 2 + 6}" text-anchor="middle">${esc(x.glyph)}</text>`;
  return `<rect class="${tileClass(role)}" x="${cx - sizePx / 2}" y="${y}" width="${sizePx}" height="${sizePx}" rx="8"/>${inner}`;
}

export function draw(spec, id) {
  const g = geometry(spec);
  const { width, height } = size(spec);
  const marker = `${id}-arrow`;
  // A small head in user units: the arrows between rows are short.
  const parts = [`<defs><marker id="${marker}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path class="dg-arrow-head" d="M0 0 10 5 0 10z"/></marker></defs>`];
  let y = PAD;
  if (g.headed) {
    g.cols.forEach((c, i) => {
      parts.push(`<rect class="dg-lane" x="${g.x0(i) + 2}" y="${PAD}" width="${g.colW - 4}" height="${height - 2 * PAD}" rx="8"/>`);
      parts.push(`<text class="dg-title dg-column${c.role && c.role !== 'neutral' ? ` dg-${c.role}-text` : ''}" x="${g.cx(i)}" y="${PAD + 18}" text-anchor="middle">${esc(c.label)}</text>`);
    });
    y += HEAD + 10;
  }
  let previous = null;
  for (const row of spec.rows) {
    const t = touches(row, g);
    if (previous && row.flow !== false) {
      for (const k of previous.out.filter((c) => t.in.includes(c))) {
        parts.push(`<path class="dg-arrow dg-flow" d="M${g.cx(k)} ${y - GAP + 4}V${y - 4}" marker-end="url(#${marker})"/>`);
      }
    }
    const h = rowHeight(row);
    if (row.items) {
      const perColumn = new Map();
      for (const it of row.items) { const k = g.index(it.at); perColumn.set(k, [...(perColumn.get(k) ?? []), it]); }
      for (const [k, group] of perColumn) {
        const cell = g.colW / group.length;
        group.forEach((it, j) => {
          const cx = g.x0(k) + cell * j + cell / 2;
          parts.push(`<g class="dg-node"><rect class="dg-slot" x="${g.x0(k) + cell * j}" y="${y}" width="${cell}" height="${h}"/>`);
          parts.push(tile(it, cx, y, TILE, it.role));
          parts.push(`<text class="dg-item" x="${cx}" y="${y + TILE + 15}" text-anchor="middle">${esc(it.label)}</text>`);
          if (it.sub) parts.push(centred(cx, y + TILE + 30, it.sub));
          parts.push('</g>');
        });
      }
    } else if (row.step) {
      const s = row.step;
      const k = s.at === undefined ? null : g.index(s.at);
      const bx = (k === null ? PAD : g.x0(k)) + 4;
      const bw = (k === null ? width - 2 * PAD : g.colW) - 8;
      const lines = s.lines ?? [];
      const textH = 18 + lines.length * 16;
      const ty = y + (h - textH) / 2 + 14;
      const tx = s.icon ? bx + 40 + (bw - 40) / 2 - 4 : bx + bw / 2;
      parts.push(`<g class="dg-node"><rect class="dg-box-2${boxRole(s.role)}" x="${bx}" y="${y}" width="${bw}" height="${h}" rx="8"/>`);
      if (s.icon) parts.push(iconSvg(s.icon, bx + 10, y + (h - 24) / 2));
      parts.push(`<text class="dg-step dg-step-label" x="${tx}" y="${ty}" text-anchor="middle">${esc(s.label)}</text>`);
      lines.forEach((l, n) => parts.push(centred(tx, ty + (n + 1) * 16, l)));
      parts.push('</g>');
    } else {
      const s = row.send;
      const a = g.cx(g.index(s.from));
      const b = g.cx(g.index(s.to));
      const dir = Math.sign(b - a);
      const mid = (a + b) / 2;
      let ty = y;
      if (hasTile(s)) { parts.push(tile(s, mid, ty, 32, s.role)); ty += 36; }
      parts.push(`<text class="dg-item" x="${mid}" y="${ty + 12}" text-anchor="middle">${esc(s.label)}</text>`);
      if (s.sub) parts.push(centred(mid, ty + 27, s.sub));
      const cls = ['dg-arrow', s.role && s.role !== 'neutral' ? `dg-${s.role}` : '', s.dashed ? 'dg-dashed' : ''].filter(Boolean).join(' ');
      parts.push(`<path class="${cls}" d="M${a - dir * 20} ${y + h - 5}H${b + dir * 20}" marker-end="url(#${marker})"/>`);
    }
    y += h + GAP;
    previous = t;
  }
  return parts.join('\n');
}
