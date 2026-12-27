/* tree: a binary tree with node states, complete or truncated (seed trees,
   Merkle trees). Nodes are numbered in heap order, as in Assay's
   Assay.Vole.HeapOrder: the root is 1 and node i has children 2i and 2i + 1;
   the leaves of a tree of depth d are 2^d … 2^(d+1) − 1.

   { "type": "tree", "title", "description",
     "depth": 3,                     // 1 to 6
     "leaves": 6,                    // optional: only the first n leaves exist
     "roles": { "5": "secret", "12": "proof" },   // node → role
     "labels": { "1": "root" },      // node → short label inside it
     "leafLabels": true }            // number the leaves 0 … n−1 under them

   In a truncated tree a node exists when some existing leaf is below it. */

import { esc, isInt, isText, checkRole, textWidth, boxRole, centred, MAX_WIDTH } from './common.mjs';

/* Eight leaves come to 280 pixels, which fits a 320-pixel phone at 1:1. */
const PAD = 12;
const LEVEL_H = 56;
const NODE_H = 26;

const slot = (spec) => Math.max(32, ...Object.values(spec.labels ?? {}).map((t) => textWidth(t, 'mono') + 12));
const leafCount = (spec) => spec.leaves ?? 2 ** spec.depth;
const levelOf = (n) => Math.floor(Math.log2(n));

/** Whether node n exists: some leaf below it is among the first `leaves`. */
export function exists(spec, n) {
  const level = levelOf(n);
  if (level > spec.depth) return false;
  const firstLeaf = n * 2 ** (spec.depth - level);
  return firstLeaf - 2 ** spec.depth < leafCount(spec);
}

export function check(spec, where) {
  const errors = [];
  if (!isInt(spec.depth, 1, 6)) return [`${where}: depth must be 1 to 6`];
  if (spec.leaves !== undefined && !isInt(spec.leaves, 1, 2 ** spec.depth)) errors.push(`${where}: leaves must be 1 to 2^depth`);
  const keyOk = (k) => /^[1-9]\d*$/.test(k) && Number(k) < 2 ** (spec.depth + 1);
  for (const [k, role] of Object.entries(spec.roles ?? {})) {
    if (!keyOk(k) || (errors.length === 0 && !exists(spec, Number(k)))) errors.push(`${where}.roles: ${k} is not a node of this tree`);
    checkRole(role, `${where}.roles.${k}`, errors);
  }
  for (const [k, t] of Object.entries(spec.labels ?? {})) {
    if (!keyOk(k)) errors.push(`${where}.labels: ${k} is not a node of this tree`);
    if (!isText(t, 6)) errors.push(`${where}.labels.${k}: a label is 1 to 6 characters`);
  }
  if (spec.leafLabels !== undefined && typeof spec.leafLabels !== 'boolean') errors.push(`${where}: leafLabels is true or false`);
  if (errors.length) return errors;
  if (size(spec).width > MAX_WIDTH) errors.push(`${where}: the figure would be wider than ${MAX_WIDTH}px; shorten the labels`);
  return errors;
}

export function size(spec) {
  return { width: 2 * PAD + 2 ** spec.depth * slot(spec), height: PAD + spec.depth * LEVEL_H + NODE_H + (spec.leafLabels ? 22 : 0) + PAD };
}

export function draw(spec) {
  const s = slot(spec);
  const pos = (n) => {
    const level = levelOf(n);
    const span = 2 ** (spec.depth - level) * s;
    return { x: PAD + (n - 2 ** level) * span + span / 2, y: PAD + level * LEVEL_H };
  };
  const nodes = [];
  for (let n = 1; n < 2 ** (spec.depth + 1); n += 1) if (exists(spec, n)) nodes.push(n);
  const parts = [];
  for (const n of nodes) {
    if (n === 1) continue;
    const a = pos(n >> 1);
    const b = pos(n);
    parts.push(`<path class="dg-tree-edge" d="M${a.x} ${a.y + NODE_H}L${b.x} ${b.y}"/>`);
  }
  const w = s - 8;
  for (const n of nodes) {
    const { x, y } = pos(n);
    const role = spec.roles?.[n];
    const fill = role && role !== 'neutral' ? ` dg-fill-${role}` : '';
    parts.push(`<g class="dg-node" data-node="${n}"><rect class="dg-box${boxRole(role)}${fill}" x="${x - w / 2}" y="${y}" width="${w}" height="${NODE_H}" rx="5"/>`);
    if (spec.labels?.[n]) parts.push(`<text class="dg-mono" x="${x}" y="${y + 17}" text-anchor="middle">${esc(spec.labels[n])}</text>`);
    parts.push('</g>');
  }
  if (spec.leafLabels) {
    for (let i = 0; i < leafCount(spec); i += 1) {
      const { x, y } = pos(2 ** spec.depth + i);
      parts.push(centred(x, y + NODE_H + 16, String(i)));
    }
  }
  return parts.join('\n');
}
