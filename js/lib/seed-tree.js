/* The GGM seed tree as a function of which rounds are revealed: pure logic,
   no DOM, unit-tested in scripts/lib/assay-site.test.mjs.

   Nodes are numbered in heap order, as the references store them (and as
   Assay.HeapOrder does): node 1 is the root, node i has children 2i and
   2i + 1, and a complete tree of depth d has its 2^d leaves at nodes
   2^d … 2^(d+1) - 1, leaf x at node 2^d + x.

   To reveal a set of leaves the signer publishes one seed per maximal
   subtree all of whose leaves are revealed (the cover). This is the shape of
   Assay.SeedTree: re-expanding a published node recovers every leaf below it
   (seedAt_eq_descend_of_cover), every revealed leaf lies below a published
   node (exists_inCover_prefix), and only revealed leaves do
   (mem_of_inCover_prefix). Assay proves this for any prefix-free leaf set,
   truncated trees included; this module draws complete trees only. */

/** @param {number} depth  @param {ReadonlySet<number>|number[]} revealedLeaves */
export function seedTreeCover(depth, revealedLeaves) {
  if (!Number.isInteger(depth) || depth < 0 || depth > 12) throw new RangeError('depth must be an integer in 0..12');
  const leaves = 1 << depth;
  const revealed = new Set(revealedLeaves);
  for (const x of revealed) {
    if (!Number.isInteger(x) || x < 0 || x >= leaves) throw new RangeError(`leaf ${x} is outside 0..${leaves - 1}`);
  }
  // full[i]: every leaf below node i is revealed. Leaves first, then parents.
  const full = new Array(2 * leaves).fill(false);
  for (let x = 0; x < leaves; x += 1) full[leaves + x] = revealed.has(x);
  for (let i = leaves - 1; i >= 1; i -= 1) full[i] = full[2 * i] && full[2 * i + 1];

  const published = [];
  const derivable = [];
  for (let i = 1; i < 2 * leaves; i += 1) {
    if (!full[i]) continue;
    if (i === 1 || !full[i >> 1]) published.push(i);
    else derivable.push(i);
  }
  return { leaves, published, derivable, full };
}

/** The leaves below node i of a complete tree of the given depth. */
export function leavesBelow(depth, i) {
  const level = Math.floor(Math.log2(i));
  const span = 1 << (depth - level);
  const first = i * span - (1 << depth);
  return Array.from({ length: span }, (_, k) => first + k);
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
