/* Fuzz tests (plan §7): submitted content is untrusted, so the markup, the
   renderers and the strict JSON reader are run on hostile text, seeded so a
   failure reproduces. The properties: nothing throws but the checks; no
   element, attribute or link that the content did not earn reaches a page;
   and whatever the strict reader accepts, JSON.parse reads the same way. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { inline, inlineUnlinked, blocks, plainText, checkHref, escapeHtml } from '../lib/markup.mjs';
import { joinMap } from '../lib/map.mjs';
import { mapPage } from '../lib/map-render.mjs';
import { parseContentJson } from '../lib/content-json.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const library = JSON.parse(await readFile(join(ROOT, 'content/assay.json'), 'utf8'));
const example = JSON.parse(await readFile(join(ROOT, 'scripts/test/fixtures/example-map.json'), 'utf8'));
const concepts = (await readdir(join(ROOT, 'content/concepts'))).filter((n) => n.endsWith('.json')).map((n) => n.replace(/\.json$/, ''));

// A small deterministic generator (mulberry32).
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const PIECES = ['<x-fuzz>', '</p>', '<script>', '" x-fuzz="1', "' onfuzz='1", '&amp;', '&', '<', '>', '"', "'", '`', '$', '*', '**', '[', ']', '(', ')', '](', '\\',
  'javascript:alert(1)', 'data:text/html,x', 'https://example.org/a"b', '//evil.example', '../index.html', '#top', '^', '_', '{', '}', '12', 'a', 'b c', 'λ', '≤', '\n', ' ', '‮', '​'];
// What the checks refuse outright; the renderer is fuzzed without them, so
// that the text it is given is text the checks let through.
const REFUSED = new Set(['\u202e', '\u200b']);
const PASSABLE = PIECES.filter((p) => !REFUSED.has(p));
// Short pieces for the labels drawn in boxes, which must fit.
const SHORT = PASSABLE.filter((p) => p.length <= 3 && p !== '\n');
const LABELS = new Set(['title', 'label', 'lines']);
function fuzzText(r, max = 12, pieces = PIECES) {
  let s = '';
  const n = 1 + Math.floor(r() * max);
  for (let i = 0; i < n; i += 1) s += pieces[Math.floor(r() * pieces.length)];
  return s;
}

const TAG = /<[^>]*>/g;
const WELL_FORMED = /^<\/?[a-zA-Z][\w:-]*(\s+[a-zA-Z_:][\w:.-]*(="[^"<>]*")?)*\s*\/?>$/;
/** Every tag is well formed, of an allowed name, with no handler, style or
    injected attribute, and every link stays within the rules. */
function assertSafe(html, allowedTags, where) {
  for (const [tag] of html.matchAll(TAG)) {
    if (tag.startsWith('<!--')) { assert.fail(`${where}: a comment reached the page: ${tag}`); }
    assert.match(tag, WELL_FORMED, `${where}: malformed tag ${tag}`);
    const name = /^<\/?([\w:-]+)/.exec(tag)[1].toLowerCase();
    assert.ok(allowedTags.has(name), `${where}: element <${name}> ${tag}`);
    // Attribute names, with their quoted values taken out.
    assert.doesNotMatch(tag.replace(/"[^"]*"/g, '""'), /\s(on[a-z]+|style|x-fuzz|srcdoc|formaction)\s*=/i, `${where}: attribute in ${tag}`);
    for (const [, href] of tag.matchAll(/\s(?:href|src|xlink:href)="([^"]*)"/g)) {
      // One pass, so an escaped entity (&amp;quot;) is not unescaped twice.
      const raw = href.replace(/&(amp|quot|#39|lt|gt);/g, (_, e) => ({ amp: '&', quot: '"', '#39': "'", lt: '<', gt: '>' })[e]);
      assert.equal(checkHref(raw), null, `${where}: link ${raw}`);
    }
  }
  assert.ok(!html.includes('<x-fuzz') && !html.includes('<script'), `${where}: raw markup from content`);
}

const MARKUP_TAGS = new Set(['a', 'code', 'span', 'strong', 'em', 'sup', 'sub', 'p', 'ul', 'ol', 'li', 'div']);

test('inline markup: hostile text never throws and never yields markup it did not earn', () => {
  const r = rng(0xA55A7);
  for (let i = 0; i < 3000; i += 1) {
    const s = fuzzText(r, 16);
    const errors = [];
    assertSafe(inline(s, errors), MARKUP_TAGS, JSON.stringify(s));
    const unlinked = inlineUnlinked(s, []);
    assertSafe(unlinked, MARKUP_TAGS, JSON.stringify(s));
    assert.doesNotMatch(unlinked, /<a\s/, 'no link from repository text');
    assert.equal(typeof plainText(s, []), 'string');
    if (/[‮​]/.test(s)) assert.ok(errors.some((e) => /bidirectional/.test(e)), 'hidden characters are reported');
    // Text with no markup character is only escaped.
    if (!/[`$*[\\]/.test(s)) assert.equal(inline(s, []), escapeHtml(s));
  }
});

test('text blocks: hostile lists, steps and notes stay inside their elements', () => {
  const r = rng(0xB10C5);
  for (let i = 0; i < 500; i += 1) {
    const item = [() => fuzzText(r), () => ({ list: [fuzzText(r), fuzzText(r)] }), () => ({ steps: [fuzzText(r)] }), () => ({ note: fuzzText(r) }), () => ({ html: '<x-fuzz>' })][Math.floor(r() * 5)]();
    const errors = [];
    assertSafe(blocks([item, fuzzText(r)], errors), MARKUP_TAGS, JSON.stringify(item));
    if (item.html) assert.ok(errors.some((e) => /unknown text block/.test(e)));
  }
});

// The text fields of a map, where an author writes.
const TEXT_KEYS = new Set(['title', 'summary', 'scope', 'family', 'standardisation', 'purpose', 'text', 'plain', 'precise', 'specRef', 'caption', 'label', 'note', 'figureCaption', 'limits', 'author', 'description', 'lines']);
function fuzzMap(map, r) {
  const walk = (v, key) => {
    if (typeof v === 'string') return TEXT_KEYS.has(key) && r() < 0.3 ? `${fuzzText(r, 4, LABELS.has(key) ? SHORT : PASSABLE)} x` : v;
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, TEXT_KEYS.has(key) ? key : k)]));
    return v;
  };
  return walk(map, '');
}

test('the map renderer: a hostile overlay is refused, or drawn with nothing it did not earn', () => {
  const base = joinMap(example, { library, concepts });
  assert.deepEqual(base.errors, []);
  const plain = mapPage(base.model, library);
  const tags = new Set([...MARKUP_TAGS, ...[...plain.matchAll(/<\/?([\w:-]+)/g)].map((m) => m[1].toLowerCase())]);
  const r = rng(0xC0FFEE);
  let drawn = 0;
  const reasons = [];
  for (let i = 0; i < 150; i += 1) {
    const m = fuzzMap(example, r);
    let joined;
    try { joined = joinMap(m, { library, concepts }); } catch (e) { assert.fail(`the join threw instead of refusing: ${e.stack}`); }
    if (!joined.model) { assert.ok(joined.errors.length > 0); reasons.push(joined.errors[0]); continue; }
    // The layout refuses a title that does not fit a map box, by name, when
    // the page is drawn (the build stops there); any other throw is a bug.
    let html;
    try { html = mapPage(joined.model, library); } catch (e) {
      assert.match(e.message, /wider than a map box|lines in a map box/, e.stack);
      reasons.push(e.message);
      continue;
    }
    drawn += 1;
    assertSafe(html, tags, `map ${i}`);
  }
  assert.ok(drawn > 10, `only ${drawn} of 150 fuzzed maps were drawn; the test checks too little (${reasons.slice(0, 5).join('; ')})`);
});

test('the strict JSON reader agrees with JSON.parse on everything it accepts', async () => {
  const text = await readFile(join(ROOT, 'scripts/test/fixtures/example-map.json'), 'utf8');
  const r = rng(0x15013);
  const SPICE = ['"', '\\', '{', '}', '[', ']', ',', ':', '\\u202e', '\\u0000', '\\ud800', ' ', '1e999', '-0', 'true', ' '];
  for (let i = 0; i < 400; i += 1) {
    const at = Math.floor(r() * text.length);
    const mutated = text.slice(0, at) + SPICE[Math.floor(r() * SPICE.length)] + text.slice(at + Math.floor(r() * 3));
    let ours;
    try { ours = parseContentJson(mutated, 'm'); } catch (e) { assert.ok(e instanceof Error && e.message.startsWith('m: '), e.message); continue; }
    assert.deepEqual(ours, JSON.parse(mutated));
  }
});
