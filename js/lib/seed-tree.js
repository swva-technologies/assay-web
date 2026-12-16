/* The GGM seed tree as a function of which rounds are revealed: pure logic,
   no DOM, unit-tested in scripts/test/seed-tree.test.mjs.

   A node is its path from the root, a string of '0' (left) and '1' (right),
   as Assay.SeedTree has it (a List Bool). The leaves, one per round, are any
   prefix-free set of paths: all paths of length d for a complete tree of
   2^d rounds, or paths of several lengths for a truncated tree.

   To reveal a set of leaves the signer publishes one seed per maximal
   subtree all of whose leaves are revealed (the cover). Assay.SeedTree
   proves, for any prefix-free leaf set: re-expanding a published node
   recovers every leaf below it (seedAt_eq_descend_of_cover), every revealed
   leaf lies below a published node (exists_inCover_prefix), and only
   revealed leaves do (mem_of_inCover_prefix). */

/** The leaves of a tree of t rounds, left to right. A power of two gives
    the complete tree. Otherwise this draws one way to truncate: one
    complete subtree per bit set in t, largest first, each hung to the left
    of a spine down the right. Schemes fix their own layout; what Assay
    proves holds for every prefix-free one. */
export function treeLeaves(t) {
  if (!Number.isInteger(t) || t < 1 || t > 4096) throw new RangeError('t must be an integer in 1..4096');
  const parts = [];
  for (let b = 12; b >= 0; b -= 1) if (t & (1 << b)) parts.push(b);
  const leaves = [];
  parts.forEach((depth, k) => {
    // The k-th subtree hangs at k right steps, then a left step (the last
    // subtree takes the spine's own end).
    const at = '1'.repeat(k) + (k < parts.length - 1 ? '0' : '');
    for (let x = 0; x < 1 << depth; x += 1) leaves.push(at + (depth ? x.toString(2).padStart(depth, '0') : ''));
  });
  return leaves;
}

/** Whether no leaf is a proper prefix of another. */
export function isPrefixFree(leaves) {
  return leaves.every((a) => leaves.every((b) => a === b || !b.startsWith(a)));
}

/** The nodes of the tree: every prefix of a leaf, root ('') first, in
    breadth-first order. */
export function treeNodes(leaves) {
  const set = new Set();
  for (const l of leaves) for (let k = 0; k <= l.length; k += 1) set.add(l.slice(0, k));
  return [...set].sort((a, b) => a.length - b.length || a.localeCompare(b));
}

/** The leaves (by index) below a node. */
export function leavesBelow(leaves, node) {
  return leaves.flatMap((l, i) => (l.startsWith(node) ? [i] : []));
}

/** Heap-order number of a node: the root is 1, children of i are 2i, 2i + 1. */
export const heapIndex = (path) => [...path].reduce((i, b) => 2 * i + Number(b), 1);

/** The published cover of a set of revealed leaves (indices into `leaves`):
    the nodes all of whose leaves are revealed and whose parent's are not
    (or the root, when every leaf is revealed); and the nodes the verifier
    recomputes below them. */
export function seedCover(leaves, revealedLeaves) {
  if (!isPrefixFree(leaves)) throw new RangeError('the leaves of a tree are prefix-free');
  const revealed = new Set(revealedLeaves);
  for (const x of revealed) {
    if (!Number.isInteger(x) || x < 0 || x >= leaves.length) throw new RangeError(`leaf ${x} is outside 0..${leaves.length - 1}`);
  }
  const nodes = treeNodes(leaves);
  const full = new Map(nodes.map((v) => [v, leavesBelow(leaves, v).every((i) => revealed.has(i))]));
  const published = [];
  const derivable = [];
  for (const v of nodes) {
    if (!full.get(v)) continue;
    if (v === '' || !full.get(v.slice(0, -1))) published.push(v);
    else derivable.push(v);
  }
  return { nodes, published, derivable, full };
}

/** Choose `opened` of `leaves` rounds uniformly: the rounds a fixed-weight
    challenge opens. The rest are revealed. `randomInt(n)` must be uniform on
    0..n-1; the figure passes one built on crypto.getRandomValues. */
export function randomOpenedRounds(leaves, opened, randomInt) {
  if (!Number.isInteger(opened) || opened < 0 || opened > leaves) throw new RangeError('opened must be in 0..leaves');
  const order = Array.from({ length: leaves }, (_, k) => k);
  for (let k = leaves - 1; k > 0; k -= 1) {
    const j = randomInt(k + 1);
    [order[k], order[j]] = [order[j], order[k]];
  }
  return new Set(order.slice(0, opened));
}

/** Uniform integer in 0..n-1 by rejection sampling on 32-bit words. */
export function cryptoRandomInt(n) {
  if (!Number.isInteger(n) || n < 1 || n > 2 ** 32) throw new RangeError('n out of range');
  const limit = Math.floor(2 ** 32 / n) * n;
  const word = new Uint32Array(1);
  for (;;) {
    globalThis.crypto.getRandomValues(word);
    if (word[0] < limit) return word[0] % n;
  }
}
