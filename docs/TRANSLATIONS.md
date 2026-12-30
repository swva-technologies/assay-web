# Translations

The site is written in English and published in other languages page by page.
Each language has its own addresses (`/es/`, `/es/start.html`), and a page is
published in a language only when `content/i18n/languages.json` lists it there.

| Folder | Language | Notes |
| --- | --- | --- |
| `zh` | Chinese (Simplified) | |
| `hi` | Hindi | |
| `es` | Spanish | |
| `ar` | Arabic | right to left |
| `fr` | French | |
| `pt` | Portuguese (Brazil) | |

**Every translation is a machine translation** until someone who reads the
language and knows the subject has checked it. The bar under the header says so
on each translated page and links to the English original, which is the one the
review records (`reviewed`) are about.

## How it works

The English text is the source and also the key. `content/i18n/<dir>/*.json`
maps an English text to its translation:

```json
{
  "Skip to content": "Saltar al contenido",
  "{n} blocks": { "one": "{n} bloque", "other": "{n} bloques" }
}
```

- In the build, `t('Skip to content')` (`scripts/lib/i18n.mjs`) gives the
  translation, or the English text when there is none.
- An edit to an English sentence retires its translations by itself: the page
  shows the new English sentence until it is translated. A page never shows a
  translation of words the English no longer says.
- A count's key is its plural form (`{n} blocks`). Its translation is one text,
  or one per CLDR plural category of the language.
- The `lines` of a figure's box are one key, joined with `|`
  (`uses the|secret key`); the translation puts its own `|` where a line ends.
- The words an interactive figure writes go through `say('…')` and
  `sayCount(n, '…', '…')` (`js/lib/say.js`), with the text as a literal. The
  build reads them from `js/figures/`, and writes their translations to
  `js/i18n/<dir>.js`, which a translated page's figure loads.
- A hand-written page (`content/pages/`) is translated paragraph by paragraph,
  with the inline tags inside the text.
- A link to a page the language does not have yet leads to the English page and
  is marked "(EN)".
- The words the stylesheet writes ("Show", "Hide") are set per language in
  `css/assay.css`, under "Languages".

## Translate a page

```bash
node scripts/translations.mjs                    # what each language and page lacks, and unused entries
node scripts/translations.mjs --missing es       # the missing texts, as a catalogue to fill in
node scripts/build.mjs                           # checks and builds
```

1. Add the page to the language's `pages` in `content/i18n/languages.json`.
2. Run `translations.mjs --missing <dir> <page>` and fill in the texts, in the
   file that fits (`site.json` holds the shell and the hand-written pages, `figures.json` the
   interactive figures, `concepts.json` the concept pages).
3. Remove the entries it reports as unused.
4. Build, run the checks, and look at the page at 320 pixels.

To add a language, add its entry to `languages.json` with `index.html` first,
its catalogue, and its "Show" and "Hide" in the stylesheet.

## What the build checks

A translation keeps its source's numbers, `code`, formulas, links, references
(`[rfc]`), tags, placeholders and names (`NAMES` in `scripts/lib/i18n.mjs`: schemes, standards,
tools). It holds no invisible or bidirectional control character and no straight
double quote where the source has none. A figure's labels must fit their boxes
in every language. These checks cannot tell whether the sentence is right: that
takes a reader.

## Rules for the text

- **Say what the English says.** Never stronger: "no fast attack is known" is
  not "secure", "tested" is not "proved", a bound "under an assumption" names it.
- **Status words are fixed.** One word per language for each verdict (table
  below), used nowhere for anything else.
- **Names stay as they are:** schemes, standards, Lean declarations, "in the
  head".
- Prefer the word a textbook in that language uses. Keep one word per concept.

| English | zh | hi | es | ar | fr | pt |
| --- | --- | --- | --- | --- | --- | --- |
| signature scheme | 签名方案 | हस्ताक्षर योजना | esquema de firma | مخطط توقيع | schéma de signature | esquema de assinatura |
| secret / public key | 私钥 / 公钥 | गुप्त / सार्वजनिक कुंजी | clave secreta / pública | مفتاح سري / علني | clé secrète / publique | chave secreta / pública |
| signer, verifier, prover | 签名者、验证者、证明者 | हस्ताक्षरकर्ता, सत्यापनकर्ता, सिद्धकर्ता | firmante, verificador, probador | الموقِّع، المتحقِّق، المبرهِن | signataire, vérifieur, prouveur | signatário, verificador, provador |
| commitment | 承诺 | प्रतिबद्धता | compromiso | التزام | engagement | compromisso |
| challenge | 挑战 | चुनौती | desafío | تحدٍّ | défi | desafio |
| hash | 哈希 | हैश | hash | تجزئة | haché, hachage | hash |
| seed | 种子 | बीज | semilla | بذرة | graine | semente |
| trapdoor | 陷门 | ट्रैपडोर | trampilla | باب سري | trappe | alçapão |
| oil and vinegar | 油与醋 | तेल और सिरका | aceite y vinagre | الزيت والخل | huile et vinaigre | óleo e vinagre |
| building block | 构件 | खंड | bloque | لبنة | bloc | bloco |
| round (of a protocol) | 轮 | दौर | ronda | جولة | ronde | rodada |
| leaf, root (of a tree) | 叶子、根 | पत्ती, मूल | hoja, raíz | ورقة، جذر | feuille, racine | folha, raiz |
| move (of a group action) | 变换 | रूपांतरण | movimiento | تحويل | déplacement | movimento |
| label of a leaf / tag of a bit (VOLE) | 标号 / 标签 | लेबल / टैग | rótulo / etiqueta | تسمية / وسم | libellé / étiquette | rótulo / etiqueta |
| assumption | 假设 | मान्यता | hipótesis | افتراض | hypothèse | hipótese |
| Proved | 已证明 | सिद्ध | Demostrado | مبرهَن | Démontré | Provado |
| Checked | 已核算 | जाँचा गया | Comprobado | مفحوص | Contrôlé | Conferido |
| Tested | 已测试 | परखा गया | Probado con tests | مختبَر | Testé | Testado |
| No evidence | 暂无证据 | साक्ष्य नहीं | Sin evidencia | لا دليل | Aucun élément de preuve | Sem evidência |

## Layout

`css/assay.css` writes left and right as `start` and `end`, so Arabic mirrors
the page. When it is drawn for a right-to-left language, a scene's or a
sequence's parties start from the right (`mirrored` in `scripts/lib/figure.mjs`);
byte strings, matrices, trees and maps keep the order the specifications give
them, and code and formulas read left to right. A formula written in plain
text, as in a claim, is put in a left-to-right isolate by the build
(`isolateFormulas`); write it whole, with no Arabic word inside it.

The four entries of the header must fit a 320-pixel phone with 12 pixels to
spare in every language: the short form of a label has its own key (`Start`).
The language menu sits in the bar under the header, not in it.

A page and its translations name one another with `hreflang` links, and the
sitemap lists them all. A visitor is never redirected by the browser's
language: the address decides.
