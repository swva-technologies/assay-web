/* Contrast of the design tokens, read from css/assay.css (adapted from the
   seLe4n site's theme-contrast test). WCAG 2.x relative luminance: 4.5:1 for
   text, 3:1 for the strokes that carry meaning in diagrams. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../../css/assay.css', import.meta.url), 'utf8');

function block(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, selector);
  const body = css.slice(start, css.indexOf('\n}', start) + 2);
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]]));
}
const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [h, l] = [lum(a), lum(b)].sort((x, y) => y - x); return (h + 0.05) / (l + 0.05); };

const light = block(':root');
const darkMedia = block('  :root:not([data-theme="light"])');
const dark = block(':root[data-theme="dark"]');

test('the two dark blocks (system preference, explicit choice) are identical', () => {
  assert.deepEqual(darkMedia, dark);
});

for (const [name, t] of [['light', { ...light }], ['dark', { ...light, ...dark }]]) {
  test(`${name}: text tokens are readable on every surface`, () => {
    const text = ['--ink', '--ink-muted', '--accent-ink', '--st-proved', '--st-assume', '--st-statement', '--st-tested', '--st-interface', '--st-planned', '--dg-secret', '--dg-public', '--dg-hash', '--dg-proof'];
    for (const fg of text) for (const bg of ['--bg', '--surface', '--surface-2', '--dg-fill']) {
      const r = contrast(t[fg], t[bg]);
      assert.ok(r >= 4.5, `${name} ${fg} ${t[fg]} on ${bg} ${t[bg]}: ${r.toFixed(2)}:1`);
    }
  });
  test(`${name}: filled controls and the focus ring`, () => {
    assert.ok(contrast(t['--on-accent'], t['--accent']) >= 4.5, `${name} on-accent`);
    for (const bg of ['--bg', '--surface']) assert.ok(contrast(t['--focus'], t[bg]) >= 3, `${name} focus on ${bg}`);
    assert.ok(contrast(t['--ink'], t['--dg-fill-2']) >= 4.5, `${name} ink on dg-fill-2`);
  });
  test(`${name}: a role's tint carries ink, and its own outline`, () => {
    for (const role of ['secret', 'public', 'hash', 'proof']) {
      for (const fg of ['--ink', '--ink-muted']) {
        const r = contrast(t[fg], t[`--tint-${role}`]);
        assert.ok(r >= 4.5, `${name} ${fg} on --tint-${role}: ${r.toFixed(2)}:1`);
      }
      const edge = contrast(t[`--dg-${role}`], t[`--tint-${role}`]);
      assert.ok(edge >= 3, `${name} --dg-${role} on its tint: ${edge.toFixed(2)}:1`);
    }
  });
}

for (const [name, t] of [['light', { ...light }], ['dark', { ...light, ...dark }]]) {
  test(`${name}: a map's edge colours stand out on the lanes and the boxes`, () => {
    const colours = Object.keys(t).filter((k) => /^--mc\d$/.test(k));
    assert.equal(colours.length, 8);
    assert.equal(new Set(colours.map((k) => t[k])).size, 8, 'eight different colours');
    for (const fg of colours) for (const bg of ['--surface-2', '--dg-fill', '--surface']) {
      const r = contrast(t[fg], t[bg]);
      assert.ok(r >= 3, `${name} ${fg} ${t[fg]} on ${bg}: ${r.toFixed(2)}:1`);
    }
  });
}
