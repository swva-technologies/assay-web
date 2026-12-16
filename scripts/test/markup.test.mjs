import test from 'node:test';
import assert from 'node:assert/strict';
import { inline, blocks, checkHref, escapeHtml, plainText } from '../lib/markup.mjs';

test('plain text is escaped, never parsed', () => {
  assert.equal(inline('<script>alert(1)</script> & "q"'), '&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;q&quot;');
  assert.equal(inline('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(escapeHtml("'"), '&#39;');
});

test('the few constructs render, with their contents escaped', () => {
  assert.equal(inline('`a<b`'), '<code>a&lt;b</code>');
  assert.equal(inline('*x*'), '<em>x</em>');
  assert.equal(inline('**x**'), '<strong>x</strong>');
  assert.equal(inline('$x < y$'), '<span class="math">x &lt; y</span>');
  assert.equal(inline('\\*not em\\*'), '*not em*');
  assert.equal(inline('a * b'), 'a * b', 'an unmatched marker is text');
});

test('links: https or same-site only', () => {
  assert.equal(inline('[spec](https://example.org/a.pdf)'), '<a href="https://example.org/a.pdf" rel="noopener noreferrer">spec</a>');
  assert.equal(inline('[up](../index.html#x)'), '<a href="../index.html#x">up</a>');
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java\tscript:x', 'data:text/html,x', 'http://example.org', '//evil.example', 'vbscript:x', 'a b.html', 'page.php']) {
    const errors = [];
    const html = inline(`[x](${bad})`, errors);
    assert.ok(errors.length > 0, `${bad} must be refused`);
    assert.doesNotMatch(html, /<a /, `${bad} must not become a link`);
    assert.ok(checkHref(bad), bad);
  }
});

test('attribute breakout through a link is impossible', () => {
  const html = inline('[x](https://e.org/"onmouseover="alert(1))');
  assert.doesNotMatch(html, /" onmouseover=/);
});

test('text blocks', () => {
  assert.equal(blocks(['a', { list: ['b'] }, { steps: ['c'] }, { note: 'd' }]),
    '<p>a</p>\n<ul><li>b</li></ul>\n<ol><li>c</li></ol>\n<div class="callout"><p>d</p></div>');
  const errors = [];
  blocks([{ html: '<b>x</b>' }], errors);
  assert.equal(errors.length, 1, 'unknown block kinds are refused');
});

test('bidirectional overrides and invisible characters are refused', () => {
  for (const c of ['\u202E', '\u2066', '\u200B', '\uFEFF']) {
    const errors = [];
    inline(`abc${c}def`, errors);
    assert.equal(errors.length, 1, JSON.stringify(c));
  }
});

test('plain text keeps what a reader sees and emits no markup', () => {
  assert.equal(plainText('a `x<y` b **bold** *em* $n^2$ [link `c`](https://example.org)'), 'a x<y b bold em n^2 link c');
  // Text that looks like HTML stays text: it is escaped where it is written,
  // never stripped by a pattern that a nested tag could survive.
  assert.equal(plainText('<scr<script>ipt>'), '<scr<script>ipt>');
  assert.equal(plainText('&lt; \\*'), '&lt; *');
  const errors = [];
  plainText('[x](javascript:alert(1))', errors);
  assert.equal(errors.length, 1);
});
