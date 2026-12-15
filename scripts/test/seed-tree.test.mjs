import test from 'node:test';
import assert from 'node:assert/strict';
import { seedTreeCover, leavesBelow, randomOpenedRounds } from '../../js/lib/seed-tree.js';

/* The three facts Assay.SeedTree proves, checked here on every subset of the
   leaves of complete trees of depth 0 to 4: the cover reaches every revealed
   leaf, reaches no hidden leaf, and no published node lies below another. */
for (let depth = 0; depth <= 4; depth += 1) {
  test(`cover of every leaf set, depth ${depth}`, () => {
    const leaves = 1 << depth;
    for (let mask = 0; mask < 2 ** leaves; mask += 1) {
      const revealed = new Set([...Array(leaves).keys()].filter((x) => mask & (1 << x)));
      const { published } = seedTreeCover(depth, revealed);
      const reached = published.flatMap((i) => leavesBelow(depth, i));
      assert.deepEqual(new Set(reached), revealed, `mask ${mask}`);
      assert.equal(reached.length, new Set(reached).size, 'no leaf is reached twice');
      for (const a of published) for (const b of published) {
        if (a !== b) { let x = b; while (x > 1) { x >>= 1; assert.notEqual(x, a, `node ${a} lies above ${b}`); } }
      }
    }
  });
}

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
  assert.throws(() => seedTreeCover(3, [8]));
  assert.throws(() => seedTreeCover(13, []));
});
