/* flow: boxes and arrows at the author's coordinates.

   { "type": "flow", "title", "description",
     "width": 880, "height": 330,                 // the viewBox
     "lanes": [ { "x", "y", "w", "h", "label" } ], // optional background bands
     "nodes": [ { "id", "x", "y", "w", "h", "title", "lines": ["…"], "role" } ],
     "edges": [ { "from", "to", "label", "role", "dashed": true } ] } */

import { esc, isNum, isId, checkRole, textWidth, boxRole, textRole, arrowMarker, MAX_WIDTH, MAX_HEIGHT } from './common.mjs';

export function check(spec, where) {
  const errors = [];
  if (!isNum(spec.width) || !isNum(spec.height) || spec.width < 100 || spec.width > MAX_WIDTH || spec.height < 60 || spec.height > MAX_HEIGHT) {
    errors.push(`${where}: width and height must be in 100..${MAX_WIDTH} and 60..${MAX_HEIGHT}`);
  }
  if (!Array.isArray(spec.nodes) || spec.nodes.length === 0) return [...errors, `${where}: nodes must be a non-empty list`];
  const ids = new Set();
  for (const [i, node] of spec.nodes.entries()) {
    const at = `${where}.nodes[${i}]`;
    if (!isId(node.id)) errors.push(`${at}: id must match [a-z][\\w-]*`);
    else if (ids.has(node.id)) errors.push(`${at}: duplicate id ${node.id}`);
    ids.add(node.id);
    for (const k of ['x', 'y', 'w', 'h']) if (!isNum(node[k])) errors.push(`${at}: ${k} must be a number`);
    if (node.x < 0 || node.y < 0 || node.x + node.w > spec.width || node.y + node.h > spec.height) errors.push(`${at}: box leaves the viewBox`);
    checkRole(node.role, at, errors);
    const lines = node.lines ?? [];
    if (!Array.isArray(lines) || lines.some((l) => typeof l !== 'string')) { errors.push(`${at}: lines must be strings`); continue; }
    if (typeof node.title !== 'string' && lines.length === 0) errors.push(`${at}: a box needs a title or lines`);
    if (typeof node.title === 'string' && textWidth(node.title, 'title') > node.w - 12) errors.push(`${at}: title "${node.title}" is too wide for its box`);
    for (const l of lines) if (textWidth(l) > node.w - 12) errors.push(`${at}: line "${l}" is too wide for its box`);
    const needed = 14 + (node.title ? 20 : 0) + lines.length * 18;
    if (needed > node.h) errors.push(`${at}: ${needed}px of text in a ${node.h}px box`);
  }
  for (const [i, edge] of (spec.edges ?? []).entries()) {
    const at = `${where}.edges[${i}]`;
    if (!ids.has(edge.from) || !ids.has(edge.to)) errors.push(`${at}: from and to must name boxes`);
    checkRole(edge.role, at, errors);
    if (edge.label !== undefined && typeof edge.label !== 'string') errors.push(`${at}: label must be a string`);
  }
  for (const [i, lane] of (spec.lanes ?? []).entries()) {
    for (const k of ['x', 'y', 'w', 'h']) if (!isNum(lane[k])) errors.push(`${where}.lanes[${i}]: ${k} must be a number`);
    if (typeof lane.label !== 'string') errors.push(`${where}.lanes[${i}]: label is required`);
  }
  return errors;
}

export const size = (spec) => ({ width: spec.width, height: spec.height });

function anchor(a, b) {
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = bc.x - ac.x;
  const dy = bc.y - ac.y;
  // Leave by the side facing the target: horizontally when the boxes do not
  // overlap in x, else vertically.
  if (a.x + a.w <= b.x || b.x + b.w <= a.x) {
    const s = { x: dx > 0 ? a.x + a.w : a.x, y: ac.y };
    const e = { x: dx > 0 ? b.x : b.x + b.w, y: bc.y };
    const m = (s.x + e.x) / 2;
    return { d: `M${s.x} ${s.y}C${m} ${s.y} ${m} ${e.y} ${e.x - Math.sign(dx) * 4} ${e.y}`, mid: { x: m, y: (s.y + e.y) / 2 } };
  }
  const s = { x: ac.x, y: dy > 0 ? a.y + a.h : a.y };
  const e = { x: bc.x, y: dy > 0 ? b.y : b.y + b.h };
  const m = (s.y + e.y) / 2;
  return { d: `M${s.x} ${s.y}C${s.x} ${m} ${e.x} ${m} ${e.x} ${e.y - Math.sign(dy) * 4}`, mid: { x: (s.x + e.x) / 2, y: m } };
}

export function draw(spec, id) {
  const marker = `${id}-arrow`;
  const parts = [arrowMarker(marker)];
  for (const lane of spec.lanes ?? []) {
    parts.push(`<rect class="dg-lane" x="${lane.x}" y="${lane.y}" width="${lane.w}" height="${lane.h}" rx="8"/>`);
    parts.push(`<text class="dg-small dg-lane-label" x="${lane.x + 10}" y="${lane.y + 18}">${esc(lane.label)}</text>`);
  }
  const byId = new Map(spec.nodes.map((n) => [n.id, n]));
  for (const edge of spec.edges ?? []) {
    const { d, mid } = anchor(byId.get(edge.from), byId.get(edge.to));
    const cls = ['dg-arrow', edge.role && edge.role !== 'neutral' ? `dg-${edge.role}` : '', edge.dashed ? 'dg-dashed' : ''].filter(Boolean).join(' ');
    parts.push(`<path class="${cls}" d="${d}" marker-end="url(#${marker})"/>`);
    if (edge.label) parts.push(`<text class="dg-small dg-edge-label" x="${mid.x}" y="${mid.y - 6}" text-anchor="middle">${esc(edge.label)}</text>`);
  }
  for (const node of spec.nodes) {
    parts.push(`<g class="dg-node" data-node="${esc(node.id)}">`);
    parts.push(`<rect class="dg-box${boxRole(node.role)}" x="${node.x}" y="${node.y}" width="${node.w}" height="${node.h}" rx="8"/>`);
    const cx = node.x + node.w / 2;
    const lines = node.lines ?? [];
    const textHeight = (node.title ? 20 : 0) + lines.length * 18;
    let y = node.y + (node.h - textHeight) / 2 + 14;
    if (node.title) {
      parts.push(`<text class="dg-title${textRole(node.role)}" x="${cx}" y="${y}" text-anchor="middle">${esc(node.title)}</text>`);
      y += 20;
    }
    for (const line of lines) {
      parts.push(`<text class="dg-small" x="${cx}" y="${y}" text-anchor="middle">${esc(line)}</text>`);
      y += 18;
    }
    parts.push('</g>');
  }
  return parts.join('\n');
}
