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
  assert.match(svg, /marker-end="url\(#dg-head\)"/);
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
  const draw = (title, box) => renderFigure({ ...ok, title, nodes: [{ ...ok.nodes[0], title: box }, ok.nodes[1]] }, 'f');
  const svg = draw('</title><SCRIPT src="x">x</script >', '<b>');
  assert.ok(svg.includes('&lt;/title&gt;&lt;SCRIPT src=&quot;x&quot;&gt;x&lt;/script &gt;') && svg.includes('&lt;b&gt;'));
  // No tag of any spelling gets through: the markup has as many as with plain words.
  const tags = (text) => text.split('<').length;
  assert.equal(tags(svg), tags(draw('Title', 'b')));
});

/* The computed types: each gallery example passes, each type refuses what it
   cannot draw honestly, and every string an author writes is escaped. */
import { readFile } from 'node:fs/promises';
import { FIGURE_TYPES, figureSize, legendHtml, rolesUsed } from '../lib/figure.mjs';
import { exists } from '../lib/figures/tree.mjs';

const gallery = Object.fromEntries(await Promise.all(['sequence', 'matrix', 'bits', 'tree', 'stack', 'scene', 'tape', 'icons'].map(async (n) => [n,
  JSON.parse(await readFile(new URL(`../../content/figures/gallery/${n}.json`, import.meta.url), 'utf8'))])));

test('every figure type has a gallery example that passes and draws inside its size', () => {
  for (const type of Object.keys(FIGURE_TYPES).filter((t) => t !== 'flow')) {
    const spec = gallery[type];
    assert.equal(spec.type, type);
    assert.deepEqual(checkFigure(spec, type), [], type);
    const { width, height } = figureSize(spec);
    const svg = renderFigure(spec, `g-${type}`);
    assert.match(svg, new RegExp(`^<svg class="diagram dg-${type}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"`));
    for (const [, x] of svg.matchAll(/\sx="(-?[\d.]+)"/g)) assert.ok(Number(x) >= 0 && Number(x) <= width, `${type}: x=${x} inside 0..${width}`);
    for (const [, y] of svg.matchAll(/\sy="(-?[\d.]+)"/g)) assert.ok(Number(y) >= 0 && Number(y) <= height, `${type}: y=${y} inside 0..${height}`);
  }
});

test('sequence: parties, steps and fit', () => {
  const s = gallery.sequence;
  const bad = (patch) => checkFigure({ ...s, ...patch });
  assert.ok(bad({ parties: [s.parties[0]] }).length, 'two parties at least');
  assert.ok(bad({ steps: [{ from: 'prover', to: 'prover', label: 'x' }] }).length, 'a message goes between two parties');
  assert.ok(bad({ steps: [{ at: 'nobody', label: 'x' }] }).length);
  assert.ok(bad({ steps: [{ at: 'prover', from: 'prover', label: 'x' }] }).length, 'a step is local or a message, not both');
  const wide = { ...s, steps: [{ from: 'prover', to: 'verifier', label: 'a label long enough to need a wider column than the minimum' }] };
  assert.deepEqual(checkFigure(wide), []);
  assert.ok(figureSize(wide).width > figureSize({ ...s, steps: [{ from: 'prover', to: 'verifier', label: 'x' }] }).width, 'columns widen to fit messages');
});

test('matrix: ranges, entry length, brackets', () => {
  const m = gallery.matrix;
  const bad = (patch) => checkFigure({ ...m, ...patch });
  assert.ok(bad({ rows: [['1', '0'], ['1']] }).length, 'rows of equal length');
  assert.ok(bad({ rows: [['123456789']] }).length, 'entries are short');
  assert.ok(bad({ regions: [{ rows: [0, 3], cols: [0, 0] }] }).length, 'a region stays inside');
  assert.ok(bad({ regions: [{ rows: [2, 1], cols: [0, 0] }] }).length, 'a range is [first, last]');
  assert.ok(bad({ brackets: [{ cols: [0, 0], label: 'a label far wider than one column' }] }).length, 'a bracket label stays within its columns');
  assert.ok(bad({ brackets: [{ rows: [0, 1], label: 'a' }, { rows: [1, 2], label: 'b' }] }).length, 'row brackets do not overlap');
  assert.ok(bad({ brackets: [{ cols: [0, 1], rows: [0, 1], label: 'a' }] }).length);
  const two = figureSize({ ...m, brackets: [{ cols: [0, 2], label: 'a' }, { cols: [1, 3], label: 'b' }] }).height;
  const one = figureSize({ ...m, brackets: [{ cols: [0, 2], label: 'a' }, { cols: [3, 5], label: 'b' }] }).height;
  assert.ok(two > one, 'overlapping column brackets take separate bands; disjoint ones share');
});

test('bits: to scale, and a label that does not fit is refused', () => {
  const b = gallery.bits;
  assert.ok(checkFigure({ ...b, scale: 2 }).some((e) => /raise the scale/.test(e)));
  assert.ok(checkFigure({ ...b, unit: 'word' }).length);
  assert.ok(checkFigure({ ...b, fields: [{ ...b.fields[0], length: 0 }] }).length);
  const svg = renderFigure(b, 'b');
  const widths = [...svg.matchAll(/<rect class="dg-box[^"]*" x="[\d.]+" y="[\d.]+" width="([\d.]+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(widths, b.fields.map((f) => f.length * b.scale), 'each field is its length times the scale');
  assert.match(svg, />32</, 'the end offset is marked');
});

test('tree: heap order, truncation', () => {
  const t = gallery.tree;
  // Depth 3, six leaves (nodes 8 … 13): node 7 (above leaves 6 and 7) and
  // nodes 14, 15 do not exist; node 3 does (above leaves 4 and 5).
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 13, 14].map((n) => exists(t, n)), [true, true, true, true, true, true, false, true, false]);
  const svg = renderFigure(t, 't');
  assert.equal([...svg.matchAll(/data-node="/g)].length, 1 + 2 + 3 + 6);
  assert.ok(checkFigure({ ...t, roles: { 7: 'proof' } }).length, 'a role on a node the truncation removed');
  assert.ok(checkFigure({ ...t, roles: { 16: 'proof' } }).length);
  assert.ok(checkFigure({ ...t, depth: 7 }).length);
  assert.ok(checkFigure({ ...t, labels: { 1: 'toolong' } }).length);
});

test('stack: imports go down, and skipping imports use the gutter', () => {
  const s = gallery.stack;
  assert.ok(checkFigure({ ...s, imports: [{ from: 'arithmetic', to: 'protocols' }] }).length, 'no upward import');
  assert.ok(checkFigure({ ...s, imports: [{ from: 'protocols', to: 'nowhere' }] }).length);
  assert.ok(checkFigure({ ...s, layers: [[{ id: 'a', label: 'A label too wide for a narrow stack' }]], width: 320, imports: [] }).length);
  const svg = renderFigure(s, 's');
  assert.equal([...svg.matchAll(/class="dg-arrow" d="M[\d.]+ [\d.]+V/g)].length, 1, 'the one layer-skipping import runs down the gutter');
});

test('scene: rows, columns, icons and fit', () => {
  const s = gallery.scene;
  const bad = (patch) => checkFigure({ ...s, ...patch });
  assert.equal(figureSize(s).width, 280, 'a scene fits a 320-pixel phone unless it says otherwise');
  assert.ok(bad({ columns: [s.columns[0]] }).length, 'two or three columns, or none');
  assert.ok(bad({ rows: [] }).length);
  assert.ok(bad({ rows: [{ items: [{ at: 'signer', icon: 'key', label: 'k' }], step: { label: 'x' } }] }).length, 'a row is one kind');
  assert.ok(bad({ rows: [{ items: [{ at: 'nobody', icon: 'key', label: 'k' }] }] }).length, 'an item names a column');
  assert.ok(bad({ rows: [{ items: [{ at: 'signer', icon: 'banana', label: 'k' }] }] }).some((e) => /icon must be one of/.test(e)), 'icons come from the set');
  assert.ok(bad({ rows: [{ items: [{ at: 'signer', label: 'k' }] }] }).length, 'an item has an icon or a glyph');
  assert.ok(bad({ rows: [{ items: [{ at: 'signer', icon: 'key', glyph: 'k', label: 'k' }] }] }).length, 'not both');
  assert.ok(bad({ rows: [{ items: [{ at: 'signer', glyph: 'long', label: 'k' }] }] }).length, 'a glyph is short');
  assert.ok(bad({ rows: [{ items: [{ at: 'signer', icon: 'key', label: 'a label too wide for half of a narrow scene' }] }] }).some((e) => /shorten it/.test(e)), 'text fits its cell');
  assert.ok(bad({ rows: [{ step: { at: 'signer', label: 'a step label too wide for one column' } }] }).length, 'text fits its box');
  assert.ok(bad({ rows: [{ send: { from: 'signer', to: 'signer', label: 'x' } }] }).length, 'a send goes between two columns');
  assert.ok(bad({ width: 200 }).length);
  const { columns, ...single } = s;
  assert.ok(checkFigure({ ...single, rows: [{ send: { from: 'signer', to: 'anyone', label: 'x' } }] }).length, 'no send without columns');
  const one = { ...single, rows: [{ items: [{ icon: 'key', label: 'key' }, { glyph: 'x', label: 'input' }] }, { step: { label: 'encrypt', icon: 'cipher' } }, { items: [{ glyph: 'y', label: 'output' }] }] };
  assert.deepEqual(checkFigure(one), []);
  const svg = renderFigure(one, 'one');
  assert.equal([...svg.matchAll(/class="dg-arrow dg-flow"/g)].length, 2, 'an arrow joins each pair of rows in the one column');
  assert.equal([...renderFigure({ ...one, rows: [one.rows[0], { ...one.rows[1], flow: false }, one.rows[2]] }, 'one').matchAll(/class="dg-arrow dg-flow"/g)].length, 1, 'flow: false leaves one out');
  // In two columns an arrow is drawn only down a column both rows touch.
  const flows = [...renderFigure(s, 'two').matchAll(/class="dg-arrow dg-flow"/g)].length;
  assert.equal(flows, 4);
});

test('the icon gallery shows every icon', async () => {
  const { ICON_NAMES } = await import('../lib/figures/icons.mjs');
  const shown = gallery.icons.rows.flatMap((r) => r.items.map((it) => it.icon));
  assert.deepEqual(shown, ICON_NAMES);
  assert.deepEqual(checkFigure(gallery.icons), []);
});

test('tape: one scale, wrapped rows, numbered parts', () => {
  const t = gallery.tape;
  const bad = (patch) => checkFigure({ ...t, ...patch });
  assert.ok(bad({ unit: 'word' }).length);
  assert.ok(bad({ perRow: 4 }).length);
  assert.ok(bad({ strings: [] }).length);
  assert.ok(bad({ strings: [{ label: 'S', parts: [{ label: 'p', length: 0 }] }] }).length, 'a part has a length');
  assert.ok(bad({ strings: [{ label: 'S', parts: [{ label: 'a part label much too long for the key of it', length: 8 }] }] }).length, 'the key fits');
  assert.ok(bad({ perRow: 8, strings: [{ label: 'S', parts: [{ label: 'p', length: 4000 }] }] }).some((e) => /raise perRow/.test(e)), 'not taller than a figure may be');
  const svg = renderFigure(t, 't');
  // 1,000 bytes at 256 to a row: four rows; the 32-byte key is an eighth of one.
  const key = /<rect class="dg-part[^"]*" x="8" y="\d+" width="([\d.]+)" height="14"/.exec(svg);
  assert.equal(Number(key[1]), (280 - 16) * 16 / 256, 'a part is as wide as its share of a row');
  // A part too narrow for its number, touching the first or the last row, is numbered on a leader.
  const slim = renderFigure({ ...t, strings: [{ label: 'S', parts: [{ label: 'a', length: 4 }, { label: 'b', length: 500 }, { label: 'c', length: 4 }] }] }, 't');
  assert.equal((slim.match(/class="dg-tape-lead"/g) ?? []).length, 2, 'two narrow parts, two leaders');
  assert.equal((slim.match(/class="dg-part-number"/g) ?? []).length, 3, 'every part has its number');
  assert.match(svg, />1,000 bytes</);
  assert.match(svg, />4  challenge</);
  const without = renderFigure({ ...t, key: false }, 't');
  assert.doesNotMatch(without, />4  challenge</, 'key: false leaves the key to the page');
  assert.ok(figureSize({ ...t, key: false }).height < figureSize(t).height);
  assert.ok(figureSize({ ...t, perRow: 128 }).height > figureSize(t).height, 'fewer units to a row, more rows');
});

test('legends name exactly the roles a figure uses', () => {
  assert.deepEqual(rolesUsed(gallery.tree), ['secret', 'proof']);
  const legend = legendHtml(gallery.tree);
  assert.match(legend, /swatch-secret/);
  assert.match(legend, /swatch-proof/);
  assert.doesNotMatch(legend, /swatch-public|swatch-hash/);
  assert.equal(legendHtml({ ...gallery.stack, layers: [[{ id: 'a', label: 'A' }]], imports: [] }), '');
});

test('every string in every type is escaped', () => {
  const evil = '<img src=x onerror=alert(1)>&';
  const specs = [
    { ...gallery.sequence, parties: [{ id: 'p', label: evil }, { id: 'q', label: 'Q' }], steps: [{ from: 'p', to: 'q', label: evil, lines: [evil] }, { at: 'q', label: evil }] },
    { ...gallery.matrix, rows: [['<b>', '&']], colLabels: ['<i>', '&'], rowLabels: [evil.slice(0, 16)], regions: [], brackets: [{ rows: [0, 0], label: evil }] },
    { ...gallery.bits, scale: 64, fields: [{ label: '<b>x', length: 8, value: '<i>', size: '&lt;' }] },
    { ...gallery.tree, labels: { 1: '<b>' } },
    { ...gallery.stack, width: 1200, layers: [[{ id: 'a', label: '<b>', lines: [evil] }]], imports: [] },
    { type: 'scene', width: 720, columns: [{ id: 'p', label: evil }, { id: 'q', label: '<b>' }], rows: [{ items: [{ at: 'p', glyph: '<b>', label: evil, sub: evil }] }, { step: { label: evil, lines: [evil] } }, { send: { from: 'p', to: 'q', label: evil, sub: evil, glyph: '&' } }] },
    { ...gallery.tape, width: 720, strings: [{ label: '<b>', parts: [{ label: evil, length: 300 }] }] },
  ];
  for (const spec of specs) {
    const svg = renderFigure({ ...spec, title: evil, description: evil }, 'e');
    assert.doesNotMatch(svg, /<(img|b|i)[\s>]/, spec.type);
    assert.doesNotMatch(svg, /&(?!amp;|lt;|gt;|quot;|#39;)/, `${spec.type}: every & is escaped`);
  }
});

test('no class that carries text is hidden by the stylesheet: a matrix entry is not a scene slot', async () => {
  const css = await readFile(new URL('../../css/assay.css', import.meta.url), 'utf8');
  const matrix = renderFigure({ type: 'matrix', title: 'T', description: 'D', rows: [['1', '0']] }, 'm');
  const scene = renderFigure({ type: 'scene', title: 'T', description: 'D', rows: [{ items: [{ icon: 'key', label: 'key' }] }] }, 's');
  const textClasses = new Set([...matrix.matchAll(/<text class="([^"]+)"/g)].flatMap((m) => m[1].split(' ')));
  assert.ok(textClasses.has('dg-cell'));
  for (const rule of css.matchAll(/\.diagram \.(dg-[a-z0-9-]+) \{[^}]*fill: none[^}]*\}/g)) {
    assert.ok(!textClasses.has(rule[1]), `.${rule[1]} is unfilled, and a matrix writes text with it`);
  }
  assert.doesNotMatch(scene, /class="dg-cell"/);
});
