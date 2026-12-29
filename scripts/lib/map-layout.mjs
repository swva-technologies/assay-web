/* The map's layout, computed at build time (plan §6): lanes are bands from
   top to bottom, blocks sit in rows inside their lane, and edges are drawn
   between block boxes. Deterministic, so the committed pages never drift.

   Three layouts are drawn for every map, and the stylesheet shows one: a
   large one from 70rem, a wide one from 48rem, and a narrow one that fits a
   320-pixel phone.
   Both are drawn at 1:1; neither is ever scaled down. */

import { textWidth } from './figures/common.mjs';
import { BLOCK_KINDS } from './map.mjs';

export const LAYOUTS = {
  large: { width: 1040, node: 176, gap: 20, pad: 12 },
  wide: { width: 700, node: 152, gap: 16, pad: 12 },
  narrow: { width: 284, node: 132, gap: 8, pad: 6 },
};

const LANE_HEAD = 30; // the lane's title, above its rows, and a line under it for edges
// The page's font is the reader's, and some run wider than the build's
// estimate. A wider font adds to every character, so the margin grows with
// the text.
const WIDER_FONT = 1.12;
// How far right of the lane title's start an edge stays.
const titleRight = (width) => Math.ceil(width * WIDER_FONT) + 12;
const ROW_GAP = 30; // room for edges between rows
const LANE_GAP = 14;
const LINE = { title: 17, small: 14 };
const INSET = 8; // text inset inside a box

/* Text as the build measures it (figures/common.mjs): the browser probe
   checks the real glyphs fit. Markup is reduced to its visible text. */
const visible = (t) => String(t).replace(/\$([^$]*)\$/g, '$1').replace(/[*`_]/g, '');

/** Words wrapped into lines no wider than `width` at text kind `kind`, also
    in a wider font (WIDER_FONT), so a line holds two words only with room to
    spare. A word wider than the line is a build error: the title must be shortened. */
export function wrap(text, width, kind) {
  const lines = [];
  let line = '';
  for (const word of visible(text).split(/\s+/).filter(Boolean)) {
    if (textWidth(word, kind) > width) throw new Error(`"${word}" is wider than a map box (${width}px); shorten the title`);
    const next = line ? `${line} ${word}` : word;
    if (!line || textWidth(next, kind) * WIDER_FONT <= width) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

/** One box's text: title lines (at most three), the kind, the verdicts. */
function boxText(b, width) {
  const inner = width - 2 * INSET;
  const title = wrap(b.title, inner, 'title');
  if (title.length > 3) throw new Error(`${b.id}: the title takes ${title.length} lines in a map box; at most 3`);
  const summary = wrap(b.summaryText, inner, 'small');
  return { title, kind: BLOCK_KINDS[b.kind], summary };
}

const boxHeight = (t) => INSET + t.title.length * LINE.title + LINE.small + t.summary.length * LINE.small + INSET;

/** Order the blocks of each lane: by `order`, then, lane after lane, by the
    mean position of their neighbours already placed (one barycentre pass,
    which removes most crossings on maps this size). Ties keep `order`. */
function orderLanes(model) {
  const neighbours = new Map(model.blocks.map((b) => [b.id, []]));
  for (const e of model.edges) { neighbours.get(e.from).push(e.to); neighbours.get(e.to).push(e.from); }
  const placed = new Map(); // id → position (lane index, then rank)
  const lanes = [];
  for (const [li, lane] of model.lanes.entries()) {
    const blocks = model.blocks.map((b, i) => ({ b, i })).filter(({ b }) => b.lane === lane.id);
    blocks.sort((x, y) => (x.b.order ?? 1e9) - (y.b.order ?? 1e9) || x.i - y.i);
    const centre = ({ b }, rank) => {
      const ps = neighbours.get(b.id).filter((n) => placed.has(n)).map((n) => placed.get(n));
      return ps.length ? ps.reduce((s, p) => s + p, 0) / ps.length : rank / Math.max(1, blocks.length - 1);
    };
    const keyed = blocks.map((x, rank) => ({ ...x, rank, key: li === 0 ? rank : centre(x, rank) }));
    keyed.sort((x, y) => x.key - y.key || x.rank - y.rank);
    keyed.forEach(({ b }, rank) => placed.set(b.id, keyed.length > 1 ? rank / (keyed.length - 1) : 0.5));
    lanes.push({ lane, blocks: keyed.map(({ b }) => b) });
  }
  return lanes;
}

/* Edges between two boxes of one row run in a channel above that row, one
   track each, so they never cross the lane's title or leave the drawing.
   Tracks are assigned shortest span first, each to the lowest track where
   it overlaps no other. */
const TRACK = 8;
const CHANNEL_PAD = 6;

function assignTracks(spans) {
  const order = spans.map((s, i) => ({ ...s, i })).sort((p, q) => (p.b - p.a) - (q.b - q.a) || p.a - q.a || p.i - q.i);
  const tracks = [];
  const out = new Array(spans.length);
  for (const s of order) {
    let t = 0;
    while ((tracks[t] ?? []).some(([a, b]) => s.a <= b + 6 && a <= s.b + 6)) t += 1;
    (tracks[t] ??= []).push([s.a, s.b]);
    out[s.i] = t;
  }
  return { tracks: tracks.length, of: out };
}

/** The layout of a joined map (map.mjs joinMap's model) for one of LAYOUTS:
    { width, height, lanes: [{ id, title, y, height }], boxes: Map(id →
    { x, y, w, h, row, text }), edges: [{ from, to, type, d }] }. */
export function layoutMap(model, name) {
  const L = LAYOUTS[name];
  const perRow = Math.max(1, Math.floor((L.width - 2 * L.pad + L.gap) / (L.node + L.gap)));
  // Rows first, with each box's x; the heights follow once the channels
  // above each row are known.
  const rowList = [];
  const laneRows = [];
  for (const { lane, blocks } of orderLanes(model)) {
    if (!blocks.length) continue;
    const first = rowList.length;
    for (let start = 0; start < blocks.length; start += perRow) {
      const slice = blocks.slice(start, start + perRow);
      const texts = slice.map((b) => boxText(b, L.node));
      const used = slice.length * L.node + (slice.length - 1) * L.gap;
      const x0 = Math.round((L.width - used) / 2);
      rowList.push({ blocks: slice, texts, h: Math.max(...texts.map(boxHeight)), xs: slice.map((_, i) => x0 + i * (L.node + L.gap)) });
    }
    laneRows.push({ lane, first, last: rowList.length - 1 });
  }
  const where = new Map();
  rowList.forEach((r, ri) => r.blocks.forEach((b, i) => where.set(b.id, { row: ri, x: r.xs[i] })));
  const shiftOf = (i) => ((i % 5) - 2) * 3;
  const port = ports(model.edges, new Map([...where].map(([id, w]) => [id, { x: w.x, w: L.node, row: w.row }])));
  const sameRow = model.edges.map((e, i) => {
    const a = where.get(e.from);
    const b = where.get(e.to);
    if (a.row !== b.row) return null;
    const [ax, bx] = port[i];
    return { row: a.row, a: Math.min(ax, bx), b: Math.max(ax, bx), i };
  }).filter(Boolean);
  const channels = rowList.map((_, ri) => assignTracks(sameRow.filter((s) => s.row === ri)));
  const trackOf = new Map();
  for (const [ri, c] of channels.entries()) sameRow.filter((s) => s.row === ri).forEach((s, k) => trackOf.set(s.i, c.of[k]));
  const channelHeight = (ri) => (channels[ri].tracks ? CHANNEL_PAD + channels[ri].tracks * TRACK : 0);

  const boxes = new Map();
  const lanes = [];
  let y = L.pad;
  for (const { lane, first, last } of laneRows) {
    const top = y;
    y += LANE_HEAD;
    for (let ri = first; ri <= last; ri += 1) {
      const r = rowList[ri];
      y += channelHeight(ri);
      r.blocks.forEach((b, i) => boxes.set(b.id, { x: r.xs[i], y, w: L.node, h: r.h, row: ri, text: r.texts[i] }));
      y += r.h + ROW_GAP;
    }
    y -= ROW_GAP;
    lanes.push({ id: lane.id, title: lane.title, y: top, height: y - top + 6, first, titleRight: L.pad + 4 + titleRight(textWidth(visible(lane.title), 'small')) });
    y += LANE_GAP + ROW_GAP;
  }
  const height = y - LANE_GAP - ROW_GAP + L.pad;
  const rows = rowsOf(boxes);
  // A lane's title sits above its first row: an edge into that row must not
  // run through it.
  for (const l of lanes) rows[l.first].title = { left: L.pad, right: l.titleRight, below: l.y + LANE_HEAD - 4 };
  const edges = model.edges.map((e, i) => {
    const a = boxes.get(e.from);
    const b = boxes.get(e.to);
    const [ax, bx] = port[i];
    const d = a.row === b.row
      ? channelPath(a, b, ax, bx, trackOf.get(i))
      : edgePath(a, b, ax, bx, rows, L.width, shiftOf(i));
    return { from: e.from, to: e.to, type: e.type, reading: Boolean(e.reading), d };
  });
  return { width: L.width, height, lanes, boxes, edges };
}

/** Where each edge meets its two boxes: [x at its source, x at its target].
    An edge leaves or enters a box on the side facing the other box (the top
    for an edge within a row), and the ends on one side of a box are spread
    evenly across it, ordered by where the other box lies. Edges into one
    box then arrive side by side, each traceable, rather than at one point. */
function ports(edges, boxes) {
  const sides = new Map();
  const add = (id, side, otherX, i, end) => {
    const key = `${id} ${side}`;
    if (!sides.has(key)) sides.set(key, []);
    sides.get(key).push({ id, otherX, i, end });
  };
  edges.forEach((e, i) => {
    const a = boxes.get(e.from);
    const b = boxes.get(e.to);
    const centre = (x) => x.x + x.w / 2;
    const [sa, sb] = a.row === b.row ? ['top', 'top'] : b.row > a.row ? ['bottom', 'top'] : ['top', 'bottom'];
    add(e.from, sa, centre(b), i, 0);
    add(e.to, sb, centre(a), i, 1);
  });
  const out = edges.map(() => [0, 0]);
  for (const list of sides.values()) {
    const box = boxes.get(list[0].id);
    list.sort((p, q) => p.otherX - q.otherX || p.i - q.i);
    const inner = box.w - 4 * INSET;
    list.forEach((p, k) => { out[p.i][p.end] = Math.round(box.x + 2 * INSET + (inner * (k + 1)) / (list.length + 1)); });
  }
  return out;
}

/** An edge within a row: up from the top of one box into its track of the
    channel above the row, along it, and down into the other. */
function channelPath(a, b, ax, bx, track) {
  const y = a.y - CHANNEL_PAD / 2 - track * TRACK - TRACK / 2;
  return rounded([[ax, a.y], [ax, y], [bx, y], [bx, b.y]]);
}

/** Rows by index: { top, bottom, spans: [[x0, x1]] } of their boxes. */
function rowsOf(boxes) {
  const rows = [];
  for (const b of boxes.values()) {
    const r = (rows[b.row] ??= { top: b.y, bottom: b.y + b.h, spans: [] });
    r.top = Math.min(r.top, b.y);
    r.bottom = Math.max(r.bottom, b.y + b.h);
    r.spans.push([b.x, b.x + b.w]);
  }
  return rows;
}

/** The x nearest `want` at which a vertical line misses every box of the
    given rows, keeping `clear` pixels from each box. */
function freeColumn(rows, width, want, clear = 4) {
  const blocked = rows.flatMap((r) => [...r.spans, ...(r.title ? [[r.title.left, r.title.right]] : [])]).map(([a, b]) => [a - clear, b + clear]).sort((p, q) => p[0] - q[0]);
  const free = [];
  let at = 3;
  for (const [a, b] of blocked) {
    if (a > at) free.push([at, a]);
    at = Math.max(at, b);
  }
  if (at < width - 3) free.push([at, width - 3]);
  let best = null;
  for (const [a, b] of free) {
    const x = Math.min(Math.max(want, a), b);
    if (best === null || Math.abs(x - want) < Math.abs(best - want)) best = x;
  }
  // No gap runs through every row: go round the outside, in the margin
  // the drawing keeps on each side.
  return best ?? (want < width / 2 ? 3 : width - 3);
}

/** A path between boxes of two rows. Between neighbouring rows, a curve from
    the bottom edge of the upper box to the top edge of the lower; across rows further apart, down the gap below the
    first row, along a column that misses every box in between, and in
    through the gap above the last, so no line passes under a box it does
    not join. `shift` separates edges that share a gap. */
function edgePath(a, b, ax, bx, rows, width, shift) {
  const down = b.row > a.row;
  const [upper, lower] = down ? [a, b] : [b, a];
  const [ux, lx] = down ? [ax, bx] : [bx, ax];
  const y1 = upper.y + upper.h;
  const y2 = lower.y;
  // Under a lane's title, an edge comes in from the side, on the line under
  // the title and above the row's channel.
  const title = rows[lower.row].title;
  const underTitle = title && lx >= title.left - 2 && lx <= title.right;
  const entry = (x, y) => (underTitle
    ? [[x, y], [title.right, y], [title.right, title.below], [lx, title.below], [lx, y2]]
    : [[x, y], [lx, y], [lx, y2]]);
  let points;
  if (Math.abs(b.row - a.row) === 1) {
    if (!underTitle) {
      const bend = (y2 - y1) / 2;
      const d = `M${ux} ${y1} C${ux} ${y1 + bend} ${lx} ${y2 - bend} ${lx} ${y2}`;
      return down ? d : reverseCurve(ux, y1, lx, y2, bend);
    }
    // The gap between the lanes, above the title.
    const gap = y1 + (y2 - y1) / 4;
    points = [[ux, y1], ...entry(ux, gap)];
  } else {
    const between = rows.slice(upper.row + 1, lower.row).filter(Boolean);
    const gapBelow = y1 + (between[0].top - y1) / 2 + shift / 2;
    const gapAbove = y2 - (y2 - between[between.length - 1].bottom) / 2 + shift / 2;
    const x = freeColumn(between, width, (ux + lx) / 2 + shift);
    points = [[ux, y1], [ux, gapBelow], [x, gapBelow], ...entry(x, gapAbove)];
  }
  if (!down) points.reverse();
  return rounded(points.filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]));
}

function reverseCurve(ux, y1, lx, y2, bend) {
  return `M${lx} ${y2} C${lx} ${y2 - bend} ${ux} ${y1 + bend} ${ux} ${y1}`;
}

/** A polyline with its corners rounded (radius up to 8). */
function rounded(points) {
  const r = 8;
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [px, py] = points[i - 1];
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    const k1 = Math.min(r, Math.hypot(x - px, y - py) / 2);
    const k2 = Math.min(r, Math.hypot(nx - x, ny - y) / 2);
    const ux = Math.sign(x - px) * (Math.abs(x - px) > 0 ? 1 : 0);
    const uy = Math.sign(y - py) * (Math.abs(y - py) > 0 ? 1 : 0);
    const vx = Math.sign(nx - x) * (Math.abs(nx - x) > 0 ? 1 : 0);
    const vy = Math.sign(ny - y) * (Math.abs(ny - y) > 0 ? 1 : 0);
    d += ` L${x - ux * k1} ${y - uy * k1} Q${x} ${y} ${x + vx * k2} ${y + vy * k2}`;
  }
  const [lx, ly] = points[points.length - 1];
  return `${d} L${lx} ${ly}`;
}
