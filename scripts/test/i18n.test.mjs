/* Translations: what a language may change, what it may not, and that a
   text with no translation shows in English. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { withLanguage, t, plural, listOf, translateContent, translateHtml, languageLinks, checkTranslation, readCatalogue, checkLanguages, needsTranslation, scriptTexts, scriptCatalogue, isolateFormulas } from '../lib/i18n.mjs';
import { mirrored } from '../lib/figure.mjs';

const ES = { dir: 'es', tag: 'es', hreflang: 'es', og: 'es_ES', name: 'Español', pages: ['index.html', 'schemes/index.html'] };
const AR = { ...ES, dir: 'ar', tag: 'ar', name: 'العربية', rtl: true };
const catalogue = (language, entries) => {
  const errors = [];
  const c = readCatalogue(language, [['x.json', entries]], errors);
  assert.deepEqual(errors, []);
  return c;
};
const inSpanish = (entries, fn, missing = new Set()) => withLanguage(ES, catalogue(ES, entries), missing, fn);

test('a text is its translation, or the English with a note of what is missing', () => {
  const missing = new Set();
  inSpanish({ 'Schemes by {who}': 'Esquemas de {who}' }, () => {
    assert.equal(t('Schemes by {who}', { who: 'X' }), 'Esquemas de X');
    assert.equal(t('Concepts'), 'Concepts');
    assert.equal(t('FAEST'), 'FAEST');
  }, missing);
  assert.deepEqual([...missing], ['Concepts'], 'a name alone needs no translation');
  assert.equal(t('Schemes by {who}', { who: 'X' }), 'Schemes by X', 'English again afterwards');
});

test('the language is restored when rendering throws', () => {
  assert.throws(() => inSpanish({}, () => { throw new Error('x'); }));
  assert.equal(t('Concepts'), 'Concepts');
});

test('a value is filled in once: a value that looks like a placeholder stays', () => {
  assert.equal(t('{a} and {b}', { a: '{b}', b: 'x' }), '{b} and x');
});

test('counts follow the language’s own plural forms', () => {
  const ar = catalogue(AR, { '{n} blocks': { one: 'لبنة واحدة', two: 'لبنتان', few: '{n} لبنات', many: '{n} لبنة', other: '{n} لبنة' } });
  withLanguage(AR, ar, new Set(), () => {
    assert.equal(plural(2, '{n} block', '{n} blocks'), 'لبنتان');
    assert.equal(plural(3, '{n} block', '{n} blocks'), '3 لبنات');
  });
  assert.equal(plural(1, '{n} block', '{n} blocks'), '1 block');
  const errors = [];
  readCatalogue(ES, [['x.json', { '{n} blocks': { few: '{n} bloques', other: '{n} bloques' } }]], errors);
  assert.match(errors.join(), /no plural form "few"/);
});

test('a list is joined as the language joins it', () => {
  assert.equal(listOf(['A', 'B', 'C']), 'A, B and C');
  inSpanish({}, () => assert.equal(listOf(['A', 'B', 'C']), 'A, B y C'));
});

test('a figure’s words are translated, its ids and roles are not, and a box breaks its own lines', () => {
  inSpanish({ secret: 'secreto', 'uses the|secret key': 'usa la clave|secreta' }, () => {
    assert.deepEqual(translateContent({ id: 'secret', role: 'secret', label: 'secret', lines: ['uses the', 'secret key'] }),
      { id: 'secret', role: 'secret', label: 'secreto', lines: ['usa la clave', 'secreta'] });
  });
});

test('a page is translated run by run, with inline tags inside the run', () => {
  inSpanish({ 'Read <a href="x.html">this</a>.': 'Lea <a href="x.html">esto</a>.', Title: 'Título', Picture: 'Dibujo', 'A caption.': 'Un pie.', Menu: 'Menú' }, () => {
    assert.equal(translateHtml('<nav aria-label="Menu">\n<h2><span class="step-n">1</span> Title</h2>\n<h3><!-- icon:key --> Title</h3><p>Read <a href="x.html">this</a>.</p><p><strong>Title</strong></p><!-- figure:a/b A caption. -->'),
      '<nav aria-label="Menú">\n<h2><span class="step-n">1</span> Título</h2>\n<h3><!-- icon:key --> Título</h3><p>Lea <a href="x.html">esto</a>.</p><p><strong>Título</strong></p><!-- figure:a/b Un pie. -->');
  });
});

test('a link to a page the language lacks leads to the English page', () => {
  inSpanish({}, () => {
    assert.equal(languageLinks('<a href="../index.html">a</a><a href="faest.html#x">b</a><a href="https://a.b/c.html">c</a><a href="#d">d</a>', 'schemes/index.html'),
      '<a href="../index.html">a</a><a href="../../schemes/faest.html#x" hreflang="en">b</a><a href="https://a.b/c.html">c</a><a href="#d">d</a>');
  });
});

test('a translation may not change numbers, code, formulas, links, tags, names or placeholders', () => {
  const ok = (a, b) => assert.deepEqual(checkTranslation(a, b), [], b);
  const bad = (a, b, re) => assert.match(checkTranslation(a, b).join('; '), re, b);
  ok('AES has 1,200 gates in `x`, $n^2$, [here](a.html).', 'AES tiene 1.200 puertas en `x`, $n^2$, [aquí](a.html).');
  ok('Published in May 2026.', '发布于2026年5月。');
  bad('Published in May 2026.', '发布于2026年6月。', /numbers/);
  bad('Published in May 2026.', 'Publicado en mayo de 2025.', /numbers/);
  bad('Uses 128 bits.', 'Usa 192 bits.', /numbers/);
  bad('Run `sign`.', 'Ejecute `firmar`.', /code/);
  bad('At most $q + 1$.', 'Como mucho $q$.', /formulas/);
  bad('See [this](a.html).', 'Vea [esto](b.html).', /links/);
  bad('A <em>word</em>.', 'Una palabra.', /tags/);
  bad('A word.', 'Una <script src="x">palabra.', /tags/);
  bad('SDitH signs.', 'Firma.', /name SDitH/);
  bad('{n} goals', 'metas', /placeholders/);
  bad('A word.', ' ', /empty/);
  bad('A word.', 'Una\u202E palabra.', /invisible/);
  bad('A word.', 'Una "palabra".', /straight double quote/);
  // A "<" in a formula or a code span opens no tag; a reference is kept.
  ok('For $h < d$ and $k > 1$, a sum.', 'Para $h < d$ y $k > 1$, una suma.');
  bad('For $h < d$, a sum.', 'Para $h > d$, una suma.', /formulas/);
  ok('[rfc] and [fips]', '[rfc] y [fips]');
  bad('[rfc] for the chains', '[fips] para las cadenas', /references/);
});

test('a figure\'s module gives its texts as literals, and its language module holds their translations', () => {
  assert.deepEqual(scriptTexts("say('Key'); sayCount(n, '{n} round', '{n} rounds'); say('Rounds t', { t });", 'x.js'), ['Key', '{n} rounds', 'Rounds t']);
  assert.throws(() => scriptTexts('say(text)', 'x.js'), /x\.js: .*literal/);
  const missing = new Set();
  const js = scriptCatalogue(ES, catalogue(ES, { Key: 'Clave', '{n} rounds': { one: '{n} ronda', other: '{n} rondas' } }), ['{n} rounds', 'Key', 'Key', 'Gone'], missing);
  const strings = JSON.parse(js.slice(js.indexOf('export default') + 15).replace(/,\n};\n$/, '\n}'));
  assert.deepEqual(strings, { Key: 'Clave', '{n} rounds': { one: '{n} ronda', other: '{n} rondas' } });
  assert.deepEqual([...missing], ['Gone']);
});

test('one text has one translation in a language', () => {
  const errors = [];
  readCatalogue(ES, [['a.json', { Word: 'Palabra' }], ['b.json', { Word: 'Vocablo' }]], errors);
  assert.match(errors.join(), /also in a\.json/);
});

test('languages.json names real pages and starts each language with its home page', () => {
  const pages = ['index.html', 'start.html', '404.html', 'schemes/index.html'];
  assert.deepEqual(checkLanguages([ES], pages), []);
  assert.match(checkLanguages([{ ...ES, pages: ['start.html'] }], pages).join(), /index\.html/);
  assert.match(checkLanguages([{ ...ES, pages: ['index.html', 'gone.html'] }], pages).join(), /gone\.html/);
  assert.match(checkLanguages([{ ...ES, pages: ['index.html', '404.html'] }], pages).join(), /404/);
  assert.match(checkLanguages([ES, ES], pages).join(), /of its own/);
});

test('right to left, the parties of a scene start from the right; a tree keeps its order', () => {
  assert.deepEqual(mirrored({ type: 'scene', columns: [1, 2], rows: [{ items: ['a', 'b'] }, { at: 1 }] }), { type: 'scene', columns: [2, 1], rows: [{ items: ['b', 'a'] }, { at: 1 }] });
  assert.deepEqual(mirrored({ type: 'sequence', parties: ['p', 'v'] }).parties, ['v', 'p']);
  const tree = { type: 'tree', leaves: [1, 2] };
  assert.equal(mirrored(tree), tree);
});

test('what needs translating is words, not formulas, code or names', () => {
  for (const s of ['$n - k$', '`keygen`', 'SHAKE256', '128', 'https://a.b/c']) assert.equal(needsTranslation(s), false, s);
  for (const s of ['round', 'the $n$ rounds']) assert.equal(needsTranslation(s), true, s);
});

test('a formula in plain Arabic text keeps its order; words, code and $formulas$ are left alone', () => {
  const show = (s) => isolateFormulas(s).replace(/\u2066/g, '<').replace(/\u2069/g, '>');
  assert.equal(show('وهو Q = V − u · Δ.'), 'وهو <Q = V − u · Δ>.');
  assert.equal(show('العدد 1 / (C(t, w) · n^w). ثم'), 'العدد <1 / (C(t, w) · n^w)>. ثم');
  assert.equal(show('مصفوفة [I | M]، باحتمال |K|^-m'), 'مصفوفة <[I | M]>، باحتمال <|K|^-m>');
  for (const same of ['Q = V − u · Δ', 'حيث $a + b$ و`x = 1` عدد', 'بناء VOLE من Fiat–Shamir', 'سطر|XOR']) assert.equal(isolateFormulas(same), same);
});
