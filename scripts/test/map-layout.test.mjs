import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { joinMap } from '../../scripts/lib/map.mjs';
import { layoutMap, LAYOUTS, wrap } from '../../scripts/lib/map-layout.mjs';
import { mapSvg, mapPage, sourceColours, anatomyData } from '../../scripts/lib/map-render.mjs';
import { checkFigure, renderFigure } from '../../scripts/lib/figure.mjs';
import { anatomyFigure } from '../../js/lib/tape.js';
import { textWidth } from '../../scripts/lib/figures/common.mjs';
import { neighbourhood, moveFrom } from '../../js/lib/map.js';

/** A double-quoted attribute's value, as text. */
const unescape = (v) => v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const read = async (p) => JSON.parse(await readFile(new URL(`../../${p}`, import.meta.url), 'utf8'));
const library = await read('content/assay.json');
const CONCEPTS = (await readdir(new URL('../../content/concepts/', import.meta.url))).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const { errors, model } = joinMap(await read('scripts/test/fixtures/example-map.json'), { library, concepts: CONCEPTS });

test('the example map joins with its evidence', () => {
  assert.deepEqual(errors, []);
});

/* The numbers of an SVG path, as [x, y] points (M, L, C and Q alike). */
const points = (d) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map(Number).reduce((ps, n, i, all) => (i % 2 ? ps : [...ps, [n, all[i + 1]]]), []);

for (const name of Object.keys(LAYOUTS)) {
  test(`${name} layout: boxes inside the drawing, apart, their text inside them`, () => {
    const L = layoutMap(model, name);
    assert.equal(L.width, LAYOUTS[name].width);
    const boxes = [...L.boxes.entries()];
    assert.equal(boxes.length, model.blocks.length);
    for (const [id, b] of boxes) {
      assert.ok(b.x >= 0 && b.x + b.w <= L.width && b.y >= 0 && b.y + b.h <= L.height, `${id} inside`);
      for (const line of b.text.title) assert.ok(textWidth(line, 'title') <= b.w - 16, `${id}: "${line}"`);
      for (const line of [b.text.kind, ...b.text.summary]) assert.ok(textWidth(line, 'small') <= b.w - 16, `${id}: "${line}"`);
    }
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const [p, a] = boxes[i];
        const [q, b] = boxes[j];
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        assert.ok(apart, `${p} and ${q} overlap`);
      }
    }
    // Every block sits in its own lane's band.
    for (const [id, b] of boxes) {
      const lane = L.lanes.find((l) => l.id === model.blocks.find((x) => x.id === id).lane);
      assert.ok(b.y >= lane.y && b.y + b.h <= lane.y + lane.height, `${id} in its lane`);
    }
  });

  test(`${name} layout: no two lines meet a box at the same point`, () => {
    const L = layoutMap(model, name);
    const ends = new Map();
    for (const e of L.edges) {
      const ps = points(e.d);
      for (const [id, p] of [[e.from, ps[0]], [e.to, ps[ps.length - 1]]]) {
        const key = `${id} ${p[0]} ${p[1]}`;
        assert.ok(!ends.has(key), `${ends.get(key)} and ${e.from} → ${e.to} meet ${id} at one point`);
        ends.set(key, `${e.from} → ${e.to}`);
      }
    }
  });

  test(`${name} layout: edges run from box to box, and long ones pass no box in between`, () => {
    const L = layoutMap(model, name);
    for (const e of L.edges) {
      const [a, b] = [L.boxes.get(e.from), L.boxes.get(e.to)];
      const ps = points(e.d);
      const [first, last] = [ps[0], ps[ps.length - 1]];
      const onEdge = (box, [x, y]) => x >= box.x && x <= box.x + box.w && (Math.abs(y - box.y) < 0.01 || Math.abs(y - (box.y + box.h)) < 0.01);
      assert.ok(onEdge(a, first), `${e.from} → ${e.to} starts on ${e.from}`);
      assert.ok(onEdge(b, last), `${e.from} → ${e.to} ends on ${e.to}`);
      if (Math.abs(a.row - b.row) > 1) {
        const lo = Math.min(a.row, b.row);
        const hi = Math.max(a.row, b.row);
        const between = [...L.boxes.values()].filter((x) => x.row > lo && x.row < hi);
        for (const [x, y] of ps) {
          for (const box of between) assert.ok(!(x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h), `${e.from} → ${e.to} passes under a box`);
        }
        // Every straight run between two points misses every box between.
        for (let i = 1; i < ps.length; i += 1) {
          const [[x1, y1], [x2, y2]] = [ps[i - 1], ps[i]];
          for (const box of between) {
            const crossesX = Math.max(x1, x2) > box.x && Math.min(x1, x2) < box.x + box.w;
            const crossesY = Math.max(y1, y2) > box.y && Math.min(y1, y2) < box.y + box.h;
            assert.ok(!(crossesX && crossesY), `${e.from} → ${e.to} runs through the box at ${box.x}, ${box.y}`);
          }
        }
      }
    }
  });
}

test('layouts are deterministic', () => {
  for (const name of Object.keys(LAYOUTS)) assert.deepEqual(layoutMap(model, name), layoutMap(model, name));
});

test('wrapping keeps words whole and refuses one wider than a box', () => {
  assert.deepEqual(wrap('Fixed-weight challenge', 116, 'title'), ['Fixed-weight', 'challenge']);
  // Fits by the estimate, but not in a font a tenth wider: two lines.
  assert.deepEqual(wrap('Seed expansion', 116, 'title'), ['Seed', 'expansion']);
  // A word that only just fits by the estimate starts no empty line.
  assert.deepEqual(wrap('Random-oracle', 110, 'title'), ['Random-oracle']);
  assert.deepEqual(wrap('$2^λ$ *bits*', 200, 'small'), ['2^λ bits']);
  assert.throws(() => wrap('Supercalifragilisticexpialidocious', 100, 'title'), /shorten the title/);
});

test('the SVG: one link per block with its verdicts in its name, edges with their ends', () => {
  const svg = mapSvg(model, 'wide');
  for (const b of model.blocks) assert.match(svg, new RegExp(`<a class="map-node" href="#${b.id}" data-block="${b.id}"[^>]*aria-label="[^"]*${b.summaryText}"`));
  assert.equal([...svg.matchAll(/class="map-edge /g)].length, model.edges.length);
  assert.match(svg, /map-edge-reduces-to map-edge-reading/);
  // Each line has the colour of the block it leaves, which carries it as a stripe.
  const colours = sourceColours(model);
  const edges = [...svg.matchAll(/<path class="(map-edge [^"]*)" data-from="([^"]+)"/g)];
  assert.equal(edges.length, model.edges.length);
  for (const [, cls, from] of edges) assert.ok(cls.split(' ').includes(`map-c${colours.get(from)}`), `${from}: ${cls}`);
  for (const id of colours.keys()) assert.match(svg, new RegExp(`data-block="${id}"[^>]*>.*?<path class="map-stripe map-c${colours.get(id)}"`));
  assert.doesNotMatch(svg, /<script|on\w+=|style=/);
});

test('the page: a concise start, every block one step away, every layer one more', () => {
  const html = mapPage(model, library, new Map());
  assert.match(html, /class="map-hint"/);
  for (const b of model.blocks) assert.match(html, new RegExp(`<article class="map-block[^"]*" id="${b.id}"`));
  assert.doesNotMatch(html, /<details[^>]* open/);
  // The no-evidence verdict is said in words, and never as a failure.
  assert.match(html, /vchip-none">No evidence</);
  assert.doesNotMatch(html, /vchip-fails/);
  // The qualifier of a bound is kept as Assay's table words it.
  assert.match(html, /Assay’s table: Proved \(a bound on the multi-target problem modulo <code>H<\/code>\)/);
  assert.match(html, /Checked: meets/);
  // A card is its kind, title, sentence and verdicts, then one fold, closed.
  for (const b of model.blocks) assert.match(html, new RegExp(`<details class="layer block-fold" id="${b.id}-how"><summary>How it works</summary>`));
  // The map comes after the blocks, with one text per block for its focus,
  // each hidden until its block is selected and each linking to the card.
  assert.ok(html.indexOf('id="blocks"') < html.indexOf('id="map"'));
  for (const b of model.blocks) assert.match(html, new RegExp(`<div class="map-info-item" id="map-info-${b.id}" data-for="${b.id}" hidden>.*?<a class="btn" href="#${b.id}">Open this block</a>`));
  // The reading level is on the page, not in the header.
  assert.equal([...html.matchAll(/id="reading-level"/g)].length, 1);
});

for (const scheme of ['faest', 'sdith', 'slh-dsa', 'lms', 'uov', 'mayo']) test(`${scheme}: a scheme page with a story and an anatomy: pictures first, one act and one set showing`, async () => {
  const faest = JSON.parse(await readFile(new URL(`../../content/maps/${scheme}.json`, import.meta.url), 'utf8'));
  const concepts = faest.blocks.map((b) => b.concept).filter(Boolean);
  const joined = joinMap(faest, { library, concepts });
  assert.deepEqual(joined.errors, []);
  const html = mapPage(joined.model, library, new Map(concepts.map((id) => [id, { id, title: id }])));
  const at = (mark) => { const i = html.indexOf(mark); assert.ok(i >= 0, mark); return i; };
  assert.ok(at('id="story"') < at('id="anatomy"') && at('id="anatomy"') < at('id="blocks"') && at('id="blocks"') < at('id="map"'));
  // One tab per act; the first act is the current one, and only it.
  const acts = faest.story.acts;
  for (const act of acts) assert.match(html, new RegExp(`<button type="button" class="tab" data-tab="story-${act.id}"`));
  assert.equal([...html.matchAll(/class="story-act is-current"/g)].length, 1);
  assert.match(html, new RegExp(`class="story-act is-current" id="story-${acts[0].id}"`));
  // Every step has its figure, with a text alternative.
  const steps = acts.flatMap((a) => a.steps).length;
  assert.equal([...html.matchAll(/<li class="story-step" id="story-[a-z-]+-\d+">\s*<div class="step-picture"><figure/g)].length, steps);
  // An analogy is marked as one.
  assert.match(html, /<p class="analogy"><strong>Analogy\.<\/strong>/);
  // One parameter set is drawn, the first; the page carries the others'
  // lengths, from which the script draws exactly what the build would
  // (same layout, js/lib/tape.js), and the table gives every size without it.
  const sets = faest.parameters.rows.map((r) => r.set);
  assert.equal([...html.matchAll(/<svg class="diagram dg-tape"/g)].length - faest.blocks.filter((b) => b.figure?.type === 'tape').length - acts.flatMap((x) => x.steps).filter((st) => st.figure.type === 'tape').length, 1);
  const carried = JSON.parse(unescape(html.match(/id="anatomy-cases" data-case="([^"]+)" data-anatomy="([^"]*)"/)[2]));
  assert.deepEqual(carried, anatomyData(joined.model));
  assert.match(html, new RegExp(`id="anatomy-cases" data-case="${sets[0]}"`));
  assert.deepEqual(carried.sets.map(([set]) => set), sets);
  for (const [i, set] of joined.model.anatomy.sets.entries()) {
    const { spec, caption } = anatomyFigure(carried, i);
    assert.deepEqual(checkFigure(spec, set.set), []);
    assert.ok(caption.startsWith(`${set.set}, to scale`));
    assert.deepEqual(spec.strings.map((x) => x.parts.map((q) => q.length)), set.strings.map((x) => x.parts.map((q) => q.length)));
    assert.deepEqual(spec.strings.map((x) => x.parts.reduce((n, q) => n + q.length, 0)), set.strings.map((x) => x.total));
    // The no-script reader has the same numbers in the table.
    const row = html.match(new RegExp(`<tr><th scope="row">${set.set}</th>(.*?)</tr>`))[1];
    assert.ok(row.endsWith(`<td>${set.strings[0].total.toLocaleString('en-US')}</td>`), set.set);
  }
  assert.match(renderFigure(anatomyFigure(carried, 0).spec, 'anatomy-figure'), /^<svg class="diagram dg-tape"/);
  assert.ok(html.includes(renderFigure(anatomyFigure(carried, 0).spec, 'anatomy-figure')), 'the drawn set is the first, as the script would draw it');
  for (const set of sets) assert.match(html, new RegExp(`<option>${set}</option>`));
  // Every block has an icon and a picture.
  for (const b of faest.blocks) {
    assert.ok(b.icon && b.figure, b.id);
    assert.match(html, new RegExp(`id="${b.id}-figure`));
  }
  // Every step names blocks, and every part of a string its block or none.
  for (const step of acts.flatMap((a) => a.steps)) assert.ok(step.blocks?.length, step.title);
  assert.match(html, /<h2 id="anatomy-heading">What a public key(, a [a-z -]+)? and a [a-z -]*signature are made of<\/h2>/);
  assert.doesNotMatch(html, /<script|\son\w+=|\sstyle=/);
});

test('the Assay page: a story of how a scheme is checked, and a picture for every part', async () => {
  const assay = JSON.parse(await readFile(new URL('../../content/maps/assay.json', import.meta.url), 'utf8'));
  const html = await readFile(new URL('../../how-it-works.html', import.meta.url), 'utf8');
  const at = (mark) => { const i = html.indexOf(mark); assert.ok(i >= 0, mark); return i; };
  // Pictures first: the story, then the parts, then the map. No anatomy.
  assert.ok(at('id="story"') < at('id="blocks"') && at('id="blocks"') < at('id="map"'));
  assert.doesNotMatch(html, /id="anatomy"/);
  const steps = assay.story.acts.flatMap((a) => a.steps);
  assert.equal([...html.matchAll(/<li class="story-step" id="story-[a-z-]+-\d+">\s*<div class="step-picture"><figure/g)].length, steps.length);
  // The page speaks of parts, and the story ends at them.
  assert.match(html, /The parts that do this: /);
  assert.doesNotMatch(html, /The blocks that do this/);
  assert.match(html, /<a class="btn btn-primary" href="#blocks">Next: the parts of Assay<\/a>/);
  for (const b of assay.blocks) {
    assert.ok(b.icon && b.figure, b.id);
    assert.match(html, new RegExp(`id="${b.id}-figure`));
  }
  // Every part is the subject of some step.
  const named = new Set(steps.flatMap((st) => st.blocks ?? []));
  for (const b of assay.blocks) assert.ok(named.has(b.id), `${b.id} is in no step of the story`);
});

test('focus: neighbourhoods and arrow keys', () => {
  const edges = [{ from: 'a', to: 'b' }, { from: 'c', to: 'a' }, { from: 'b', to: 'c' }];
  assert.deepEqual(neighbourhood(edges, 'a'), { near: new Set(['b', 'c']), edges: new Set([0, 1]) });
  assert.deepEqual(neighbourhood(edges, 'z'), { near: new Set(), edges: new Set() });
  const boxes = [{ id: 'a', row: 0, x: 0 }, { id: 'b', row: 0, x: 100 }, { id: 'c', row: 1, x: 90 }, { id: 'd', row: 1, x: 10 }];
  assert.equal(moveFrom(boxes, 'a', 'ArrowRight'), 'b');
  assert.equal(moveFrom(boxes, 'b', 'ArrowRight'), null);
  assert.equal(moveFrom(boxes, 'b', 'ArrowDown'), 'c');
  assert.equal(moveFrom(boxes, 'a', 'ArrowDown'), 'd');
  assert.equal(moveFrom(boxes, 'd', 'ArrowUp'), 'a');
  assert.equal(moveFrom(boxes, 'a', 'ArrowUp'), null);
  assert.equal(moveFrom(boxes, 'a', 'Enter'), null);
});

test('no edge runs through a lane title, on either map, at any width', async () => {
  const derived = { ...await read('content/derived/assay.json'), id: 'assay' };
  const assay = joinMap(await read('content/maps/assay.json'), { library, concepts: CONCEPTS, derived });
  assert.deepEqual(assay.errors, []);
  for (const m of [model, assay.model]) {
    for (const name of Object.keys(LAYOUTS)) {
      const L = layoutMap(m, name);
      const LP = LAYOUTS[name].pad;
      // The title's box as the build estimates it, generously: 12px text on
      // a baseline 17px into the lane, from 6px above to 4px below it.
      const boxes = L.lanes.map((l) => ({ x0: LP + 2, x1: LP + 4 + textWidth(l.title, 'small') + 6, y0: l.y + 6, y1: l.y + 22 }));
      for (const e of L.edges) {
        const ps = points(e.d);
        for (let i = 1; i < ps.length; i += 1) {
          const [[ax, ay], [bx, by]] = [ps[i - 1], ps[i]];
          for (const b of boxes) {
            // A segment's bounding box meeting the title's: edges here are
            // horizontal, vertical or short corners, so this is exact enough.
            const hit = Math.max(ax, bx) >= b.x0 && Math.min(ax, bx) <= b.x1 && Math.max(ay, by) >= b.y0 && Math.min(ay, by) <= b.y1;
            assert.ok(!hit, `${m.id} ${name}: ${e.from} → ${e.to} crosses a lane title near (${ax}, ${ay})`);
          }
        }
      }
    }
  }
});

test('an anatomy label is text everywhere it is shown, the heading included', async () => {
  const map = JSON.parse(await readFile(new URL('../../content/maps/faest.json', import.meta.url), 'utf8'));
  map.anatomy.strings[0].label = '<img src=x>';
  const concepts = map.blocks.map((b) => b.concept).filter(Boolean);
  const joined = joinMap(map, { library, concepts });
  if (!joined.model) { assert.ok(joined.errors.length > 0); return; }
  const html = mapPage(joined.model, library, new Map(concepts.map((id) => [id, { id, title: id }])));
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /What a &lt;img src=x&gt;/);
});
