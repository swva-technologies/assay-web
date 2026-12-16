/* Pure logic of a map's focus (no DOM; scripts/test/map-focus.test.mjs):
   which blocks and edges a selection lights, and where the arrow keys move
   between boxes. */

/** The neighbourhood of a block: { near: Set of block ids, edges: Set of
    edge indices }, for edges given as [{ from, to }]. */
export function neighbourhood(edges, id) {
  const near = new Set();
  const lit = new Set();
  edges.forEach((e, i) => {
    if (e.from === id) { near.add(e.to); lit.add(i); }
    if (e.to === id) { near.add(e.from); lit.add(i); }
  });
  near.delete(id);
  return { near, edges: lit };
}

/** The box an arrow key moves to from `id`, among boxes [{ id, row, x }]:
    left and right within the row, up and down to the nearest box by x in
    the row above or below. Null at an edge of the map. */
export function moveFrom(boxes, id, key) {
  const here = boxes.find((b) => b.id === id);
  if (!here) return null;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const row = boxes.filter((b) => b.row === here.row).sort((a, b) => a.x - b.x);
    const i = row.indexOf(here) + (key === 'ArrowRight' ? 1 : -1);
    return row[i]?.id ?? null;
  }
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const rows = [...new Set(boxes.map((b) => b.row))].sort((a, b) => a - b);
    const target = rows[rows.indexOf(here.row) + (key === 'ArrowDown' ? 1 : -1)];
    if (target === undefined) return null;
    const row = boxes.filter((b) => b.row === target);
    row.sort((a, b) => Math.abs(a.x - here.x) - Math.abs(b.x - here.x) || a.x - b.x);
    return row[0].id;
  }
  return null;
}
