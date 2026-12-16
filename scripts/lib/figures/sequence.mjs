/* sequence: two to four parties and the messages between them, in time
   order (protocol rounds). The layout is computed: parties are columns,
   each step a row.

   { "type": "sequence", "title", "description",
     "parties": [ { "id": "prover", "label": "Prover", "role": "secret" } ],
     "steps": [
       { "from": "prover", "to": "verifier", "label": "commitment", "lines": ["…"], "role", "dashed" },
       { "at": "verifier", "label": "draw a challenge", "lines": ["…"], "role" }  // a step on one side
     ] } */

import { esc, isId, isText, checkRole, textWidth, boxRole, textRole, arrowMarker, centred, MAX_WIDTH, MAX_HEIGHT } from './common.mjs';

const PAD = 16;
const HEAD_H = 40;
const MIN_COL = 180;
const ROW = 22;       // per text line
const ROW_GAP = 18;   // between steps

function columnWidth(spec) {
  let w = MIN_COL;
  for (const p of spec.parties) w = Math.max(w, textWidth(p.label, 'title') + 32);
  // A local step is drawn in a box on its party's column; a message spans
  // the gap between two columns, so it constrains the column width too.
  for (const s of spec.steps) {
    const widest = Math.max(textWidth(s.label, 'text'), ...(s.lines ?? []).map((l) => textWidth(l)));
    if (s.at !== undefined) w = Math.max(w, widest + 28);
    else {
      const span = Math.abs(index(spec, s.to) - index(spec, s.from)) || 1;
      w = Math.max(w, (widest + 24) / span);
    }
  }
  return Math.ceil(w);
}

const index = (spec, id) => spec.parties.findIndex((p) => p.id === id);
const stepHeight = (s) => (1 + (s.lines?.length ?? 0)) * ROW + (s.at !== undefined ? 12 : 8);

export function check(spec, where) {
  const errors = [];
  if (!Array.isArray(spec.parties) || spec.parties.length < 2 || spec.parties.length > 4) return [`${where}: parties must list 2 to 4 parties`];
  const ids = new Set();
  for (const [i, p] of spec.parties.entries()) {
    const at = `${where}.parties[${i}]`;
    if (!isId(p.id)) errors.push(`${at}: id must match [a-z][\\w-]*`);
    else if (ids.has(p.id)) errors.push(`${at}: duplicate id ${p.id}`);
    ids.add(p.id);
    if (!isText(p.label, 40)) errors.push(`${at}: label is required (at most 40 characters)`);
    checkRole(p.role, at, errors);
  }
  if (!Array.isArray(spec.steps) || spec.steps.length === 0 || spec.steps.length > 40) return [...errors, `${where}: steps must list 1 to 40 steps`];
  for (const [i, s] of spec.steps.entries()) {
    const at = `${where}.steps[${i}]`;
    if (s.at !== undefined) {
      if (!ids.has(s.at) || s.from !== undefined || s.to !== undefined) errors.push(`${at}: a local step names one party in "at" and no "from" or "to"`);
    } else if (!ids.has(s.from) || !ids.has(s.to) || s.from === s.to) errors.push(`${at}: a message goes "from" one party "to" another`);
    if (!isText(s.label, 80)) errors.push(`${at}: label is required (at most 80 characters)`);
    if (s.lines !== undefined && (!Array.isArray(s.lines) || s.lines.length > 4 || !s.lines.every((l) => isText(l, 80)))) errors.push(`${at}: lines must be at most 4 strings`);
    checkRole(s.role, at, errors);
  }
  if (errors.length) return errors;
  const { width, height } = size(spec);
  if (width > MAX_WIDTH || height > MAX_HEIGHT) errors.push(`${where}: the figure would be ${width}×${height}; shorten the labels or split it`);
  return errors;
}

export function size(spec) {
  const col = columnWidth(spec);
  return {
    width: spec.parties.length * col + 2 * PAD,
    height: PAD + HEAD_H + ROW_GAP + spec.steps.reduce((h, s) => h + stepHeight(s) + ROW_GAP, 0) + PAD,
  };
}

export function draw(spec, id) {
  const col = columnWidth(spec);
  const { height } = size(spec);
  const cx = (i) => PAD + col * i + col / 2;
  const marker = `${id}-arrow`;
  const parts = [arrowMarker(marker)];
  const bottom = height - PAD;
  spec.parties.forEach((p, i) => {
    parts.push(`<line class="dg-lifeline" x1="${cx(i)}" y1="${PAD + HEAD_H}" x2="${cx(i)}" y2="${bottom}"/>`);
    parts.push(`<g class="dg-node" data-node="${esc(p.id)}"><rect class="dg-box${boxRole(p.role)}" x="${PAD + col * i + 8}" y="${PAD}" width="${col - 16}" height="${HEAD_H}" rx="8"/>`);
    parts.push(`<text class="dg-title${textRole(p.role)}" x="${cx(i)}" y="${PAD + 26}" text-anchor="middle">${esc(p.label)}</text></g>`);
  });
  let y = PAD + HEAD_H + ROW_GAP;
  for (const s of spec.steps) {
    const h = stepHeight(s);
    const lines = s.lines ?? [];
    if (s.at !== undefined) {
      const i = index(spec, s.at);
      parts.push(`<g class="dg-node"><rect class="dg-box-2${boxRole(s.role)}" x="${PAD + col * i + 6}" y="${y}" width="${col - 12}" height="${h}" rx="6"/>`);
      parts.push(`<text class="dg-step${textRole(s.role)}" x="${cx(i)}" y="${y + 21}" text-anchor="middle">${esc(s.label)}</text>`);
      lines.forEach((l, k) => parts.push(centred(cx(i), y + 21 + (k + 1) * ROW, l)));
      parts.push('</g>');
    } else {
      const a = index(spec, s.from);
      const b = index(spec, s.to);
      const dir = Math.sign(b - a);
      const arrowY = y + h - 6;
      const mid = (cx(a) + cx(b)) / 2;
      const cls = ['dg-arrow', s.role && s.role !== 'neutral' ? `dg-${s.role}` : '', s.dashed ? 'dg-dashed' : ''].filter(Boolean).join(' ');
      parts.push(`<path class="${cls}" d="M${cx(a) + dir * 4} ${arrowY}H${cx(b) - dir * 6}" marker-end="url(#${marker})"/>`);
      parts.push(`<text class="dg-step${textRole(s.role)}" x="${mid}" y="${y + 15}" text-anchor="middle">${esc(s.label)}</text>`);
      lines.forEach((l, k) => parts.push(centred(mid, y + 15 + (k + 1) * ROW, l)));
    }
    y += h + ROW_GAP;
  }
  return parts.join('\n');
}
