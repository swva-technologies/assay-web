import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFigure, renderFigure } from '../lib/figure.mjs';

const ok = {
  type: 'flow', title: 'T', description: 'D', width: 400, height: 200,
  nodes: [
    { id: 'a', x: 10, y: 10, w: 150, h: 60, title: 'Alpha', lines: ['one'] },
    { id: 'b', x: 240, y: 10, w: 150, h: 60, title: 'Beta', role: 'proof' },
  ],
  edges: [{ from: 'a', to: 'b', label: 'go' }],
};

test('a well-formed figure passes and draws', () => {
  assert.deepEqual(checkFigure(ok), []);
  const svg = renderFigure(ok, 'f');
  assert.match(svg, /role="img" aria-labelledby="f-title f-desc"/);
  assert.match(svg, /marker-end="url\(#f-arrow\)"/);
});

test('figures are checked before they are drawn', () => {
  const bad = (patch) => checkFigure({ ...ok, ...patch });
  assert.ok(bad({ type: 'svg' }).length);
  assert.ok(bad({ description: '' }).length, 'the text alternative is required');
  assert.ok(bad({ nodes: [{ ...ok.nodes[0], w: 1000 }] }).length, 'a box may not leave the viewBox');
  assert.ok(bad({ nodes: [{ ...ok.nodes[0], title: 'A title far too long for a box this narrow' }] }).length, 'text must fit its box');
  assert.ok(bad({ nodes: [ok.nodes[0], { ...ok.nodes[1], role: 'red' }] }).length);
  assert.ok(bad({ edges: [{ from: 'a', to: 'zz' }] }).length);
});

test('figure text is escaped', () => {
  const svg = renderFigure({ ...ok, title: '</title><script>x</script>', nodes: [{ ...ok.nodes[0], title: '<b>' }, ok.nodes[1]] }, 'f');
  assert.doesNotMatch(svg, /<script>|<b>/);
});
