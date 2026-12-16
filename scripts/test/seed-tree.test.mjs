import test from 'node:test';
import assert from 'node:assert/strict';
import { treeLeaves, isPrefixFree, treeNodes, leavesBelow, seedCover, heapIndex, randomOpenedRounds } from '../../js/lib/seed-tree.js';

/* The three facts Assay.SeedTree proves for any prefix-free leaf set,
   checked here on every subset of the leaves of the trees of 1 to 12
   rounds, complete and truncated: the cover reaches every revealed leaf,
   reaches no hidden leaf, and no published node lies below another. */
for (let t = 1; t <= 12; t += 1) {
  test(`cover of every leaf set, ${t} rounds`, () => {
    const leaves = treeLeaves(t);
    assert.equal(leaves.length, t);
    assert.ok(isPrefixFree(leaves));
    for (let mask = 0; mask < 2 ** t; mask += 1) {
      const revealed = new Set([...Array(t).keys()].filter((x) => mask & (1 << x)));
      const { published } = seedCover(leaves, revealed);
      const reached = published.flatMap((v) => leavesBelow(leaves, v));
      assert.deepEqual(new Set(reached), revealed, `mask ${mask}`);
      assert.equal(reached.length, new Set(reached).size, 'no leaf is reached twice');
      for (const a of published) for (const b of published) if (a !== b) assert.ok(!b.startsWith(a), `${a} lies above ${b}`);
    }
  });
}

test('a power of two is the complete tree', () => {
  for (let d = 0; d <= 6; d += 1) {
    const leaves = treeLeaves(2 ** d);
    assert.ok(leaves.every((l) => l.length === d));
    assert.deepEqual(leaves.map(heapIndex), Array.from({ length: 2 ** d }, (_, x) => 2 ** d + x));
  }
});

test('a truncated tree has one complete subtree per bit of t', () => {
  // 11 = 8 + 2 + 1: subtrees under '0', '10' and the leaf '11'.
  assert.deepEqual(treeLeaves(11), ['0000', '0001', '0010', '0011', '0100', '0101', '0110', '0111', '100', '101', '11']);
  assert.deepEqual(treeNodes(['0', '1']), ['', '0', '1']);
  assert.deepEqual(seedCover(treeLeaves(11), [8, 9, 10]).published, ['1']);
  assert.deepEqual(seedCover(treeLeaves(11), [0, 1, 2, 3, 10]).published, ['00', '11']);
});

test('a fixed-weight challenge opens exactly w rounds', () => {
  let state = 7;
  const rng = (n) => { state = (state * 1103515245 + 12345) % 2 ** 31; return state % n; };
  for (const [t, w] of [[16, 5], [8, 0], [8, 8], [32, 9]]) {
    const opened = randomOpenedRounds(t, w, rng);
    assert.equal(opened.size, w);
    for (const x of opened) assert.ok(x >= 0 && x < t);
  }
});

test('input outside the tree is refused', () => {
  assert.throws(() => seedCover(treeLeaves(8), [8]));
  assert.throws(() => seedCover(['0', '01'], []));
  assert.throws(() => treeLeaves(0));
});

test('16 rounds, 5 opened: at most 8 published seeds, 6.6 on average (the concept page says so)', () => {
  const leaves = treeLeaves(16);
  let total = 0;
  let count = 0;
  let most = 0;
  for (let mask = 0; mask < 2 ** 16; mask += 1) {
    const revealed = [...Array(16).keys()].filter((x) => mask & (1 << x));
    if (revealed.length !== 11) continue;
    const k = seedCover(leaves, revealed).published.length;
    total += k;
    count += 1;
    most = Math.max(most, k);
  }
  assert.equal(most, 8);
  assert.equal((total / count).toFixed(1), '6.6');
});
