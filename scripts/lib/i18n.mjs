/* Languages (docs/TRANSLATIONS.md). The English text is the source, and is
   also the key: t('Skip to content') is the same words in the language being
   rendered, or the English ones when nobody has translated them. So the
   English pages need no catalogue, an edit to an English sentence retires its
   translations by itself, and a page can never show a translation of words
   the English page no longer says.

   A catalogue is content/i18n/<dir>/*.json, one flat object per file from the
   English text to its translation. A count's key is its plural form, and its
   translation may be an object of forms by CLDR category.

   Translations are content like any other: checkTranslation() holds each one
   to its source, so that numbers, code, formulas, links, tags and names
   cannot change on the way. The words around them still need a reader. */

import { posix } from 'node:path';

const ENGLISH = { dir: '', tag: 'en', hreflang: 'en', og: 'en_US', name: 'English' };
let active = { language: ENGLISH, catalogue: null, missing: null };

/** Runs `fn` with t() and plural() in `language`; strings that have no
    translation are added to `missing`. Rendering is synchronous, so the
    language is module state, restored on the way out. */
export function withLanguage(language, catalogue, missing, fn) {
  const before = active;
  active = { language, catalogue, missing };
  try { return fn(); } finally { active = before; }
}
export const currentLanguage = () => active.language;
const translated = () => active.language !== ENGLISH;

const fill = (text, vars) => (vars ? text.replace(/\{([a-z]\w*)\}/gi, (whole, k) => (Object.hasOwn(vars, k) ? String(vars[k]) : whole)) : text);

/* What a formula written in plain text holds and prose does not. */
const OPERATOR = /[=^·−+⊕×≤≥]| \/ | \| |\|\w+\|/u;
const [LRI, PDI] = ['\u2066', '\u2069'];

/** In a right-to-left sentence, a formula in plain text ("Q = V − u · Δ")
    would be laid out from right to left around its operators, which changes
    what it says. This puts each one in a left-to-right isolate. Formulas
    between dollars, code and tags are left alone: the page isolates those. */
export function isolateFormulas(text) {
  if (!/\p{Script=Arabic}/u.test(text)) return text;
  return text.split(/(\$[^$]*\$|`[^`]*`|<[^>]*>|\]\([^)]*\))/).map((part, i) => (i % 2 ? part
    : part.replace(/[^\p{Script=Arabic}\u064B-\u0670،؛؟]+/gu, (run) => {
      const [, lead, body, tail] = /^([\s:.,)\]«»*]*)([^]*?)([\s:.,([«»*]*)$/.exec(run);
      return OPERATOR.test(body) && body.length > 2 ? `${lead}${LRI}${body}${PDI}${tail}` : run;
    }))).join('');
}
const isolated = (found) => (typeof found === 'string' ? isolateFormulas(found)
  : Object.fromEntries(Object.entries(found).map(([k, v]) => [k, isolateFormulas(v)])));

function lookup(text) {
  const found = active.catalogue.strings.get(text);
  if (found !== undefined) active.catalogue.used.add(text);
  if (found === undefined && !active.catalogue.values.has(text.replace(/[\u2066\u2069]/g, '')) && needsTranslation(text)) active.missing.add(text);
  return found !== undefined && active.language.rtl ? isolated(found) : found;
}

/** The text in the language being rendered, its {names} filled in. */
export function t(text, vars) {
  if (!translated() || typeof text !== 'string') return fill(text, vars);
  const found = lookup(text);
  return fill(typeof found === 'string' ? found : text, vars);
}

/** A count: plural(3, '{n} block', '{n} blocks'). */
export function plural(n, one, other, vars = {}) {
  const all = { n, ...vars };
  if (!translated()) return fill(n === 1 ? one : other, all);
  const found = lookup(other);
  if (found === undefined) return fill(n === 1 ? one : other, all);
  if (typeof found === 'string') return fill(found, all);
  return fill(found[new Intl.PluralRules(active.language.tag).select(n)] ?? found.other, all);
}

/** "a, b and c", as the language writes it. */
export function listOf(items) {
  if (translated()) return new Intl.ListFormat(active.language.tag, { type: 'conjunction' }).format(items);
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/* A reference cited by its key, as a specRef does: "[rfc] §4". */
const CITED = /\[[a-z][a-z0-9-]*\](?!\()/g;

/** Whether a string has words to translate, once its code, formulas and the
    names that stay as they are have been taken out. */
export function needsTranslation(text) {
  const rest = text.replace(/`[^`]*`/g, ' ').replace(/(?<!\\)\$[^$]*\$/g, ' ').replace(/<[^>]*>/g, ' ').replace(NAME, ' ').replace(CITED, ' ').replace(/https?:\S+/g, ' ');
  return /\p{L}{2,}/u.test(rest);
}

/* Fields of a content file that hold ids, names of files and the like,
   never words a reader sees. */
const NOT_TEXT = new Set(['id', 'type', 'icon', 'role', 'roles', 'glyph', 'at', 'from', 'to', 'key', 'url', 'schema', 'status', 'kind', 'module', 'commit', 'repository', 'interactive', 'concept', 'claims']);

/** A copy of a content value with every text in it translated. */
export function translateContent(value, key = '') {
  if (!translated()) return value;
  if (typeof value === 'string') return NOT_TEXT.has(key) ? value : t(value);
  // The lines of a box are one sentence broken to fit: translated as one,
  // with "|" where a line ends, since a language breaks it elsewhere.
  if (key === 'lines' && Array.isArray(value)) return t(value.join('|')).split('|');
  if (Array.isArray(value)) return value.map((x) => translateContent(x, key));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, x]) => [k, k === 'roles' ? x : translateContent(x, k)]));
  return value;
}

/* ---------- Hand-written pages ---------- */

const INLINE = new Set(['a', 'strong', 'em', 'code', 'span']);

/** A page body with its text translated, run by run: a run is the text
    between two block tags, with the inline tags in it. A figure's caption is
    a run of its own; an icon, a step's number or a tag around the whole run
    stays out of it. */
export function translateHtml(html) {
  if (!translated()) return html;
  const tokens = html.match(/<!--[^]*?-->|<[^>]+>|[^<]+/g) ?? [];
  const links = []; // for each open <a>, whether it is inline
  let out = '';
  let run = '';
  const flush = () => { out += translateRun(run); run = ''; };
  for (const token of tokens) {
    const tag = /^<\/?([a-z][a-z0-9]*)/i.exec(token)?.[1];
    let inline = !tag;
    if (tag && INLINE.has(tag)) {
      inline = true;
      if (tag === 'a') {
        if (token.startsWith('</')) inline = links.pop();
        else links.push(inline = !token.includes('class="card-link"'));
      }
    }
    const comment = token.startsWith('<!--');
    if (comment) inline = /^<!-- icon:/.test(token);
    if (inline) { run += token; continue; }
    flush();
    const figure = comment && /^<!-- figure:(\S+) ([^]*?) -->$/.exec(token);
    out += figure ? `<!-- figure:${figure[1]} ${t(figure[2])} -->`
      : token.replace(/(\saria-label=")([^"]*)(")/g, (_, a, text, b) => `${a}${t(text)}${b}`);
  }
  flush();
  return out;
}

function translateRun(run) {
  const [, lead, text, tail] = /^(\s*)([^]*?)(\s*)$/.exec(run);
  if (!text) return run;
  const peel = /^(<!-- icon:[a-z-]+ -->\s*|<span class="step-n">\d+<\/span>\s*)([^]+)$/.exec(text);
  if (peel) return `${lead}${peel[1]}${translateRun(peel[2])}${tail}`;
  const whole = /^(<([a-z]+)[^>]*>)([^<]*)(<\/\2>)$/.exec(text);
  if (whole) return `${lead}${whole[1]}${t(whole[3])}${whole[4]}${tail}`;
  return `${lead}${t(text)}${tail}`;
}

/** Links of a translated page: one to a page the language does not have
    leads to the English page, and says so. `path` is the page's path within
    its language. */
export function languageLinks(html, path) {
  if (!translated()) return html;
  const { pages } = active.language;
  const up = '../'.repeat(path.split('/').length);
  return html.replace(/(<a\b[^>]*?\shref=")([^"#]+\.html)((?:#[^"]*)?")/g, (whole, before, file, after) => {
    if (/^[a-z][a-z0-9+.-]*:|^\//i.test(file)) return whole;
    const target = posix.normalize(posix.join(posix.dirname(path), file));
    return pages.includes(target) ? whole : `${before}${up}${target}${after} hreflang="en"`;
  });
}

/* ---------- Words written by script ---------- */

/** The texts a module writes through js/lib/say.js. They are read from its
    source, so each is a literal in single quotes. */
export function scriptTexts(source, path) {
  const calls = [...source.matchAll(/\bsay(Count)?\(/g)].length;
  const found = [...source.matchAll(/\bsay\('([^'\\]+)'|\bsayCount\([^']*'[^'\\]+', '([^'\\]+)'/g)].map((m) => m[1] ?? m[2]);
  if (found.length !== calls) throw new Error(`${path}: every say() and sayCount() takes its text as a literal in single quotes`);
  return found;
}

/** The module js/lib/say.js loads for a language: those texts, translated. */
export function scriptCatalogue(language, catalogue, texts, missing) {
  return withLanguage(language, catalogue, missing, () => {
    const lines = [...new Set(texts)].sort().flatMap((text) => {
      const found = lookup(text);
      return found === undefined ? [] : [`  ${JSON.stringify(text)}: ${JSON.stringify(found)},\n`];
    });
    return `/* Written by scripts/build.mjs from content/i18n/${language.dir}/: do not edit. */\nexport default {\n${lines.join('')}};\n`;
  });
}

/* ---------- Checks ---------- */

/** Names a translation keeps as they are. */
export const NAMES = ['SLH-DSA', 'ML-DSA', 'FAEST', 'SDitH', 'UOV', 'MAYO', 'LMS', 'HSS', 'XMSS', 'FORS', 'WOTS', 'SPHINCS+', 'Assay', 'Lean', 'VCVio', 'Mathlib', 'NIST', 'ACVP', 'FIPS', 'RFC', 'AES', 'RSA', 'SHAKE128', 'SHAKE256', 'SHA-256', 'SHA-3', 'GGM', 'VOLE', 'QuickSilver', 'Merkle', 'Fiat–Shamir', 'JSON', 'GNU GPL v3', 'EUF-CMA', 'EUF-NMA', 'GitHub'];
const NAME = new RegExp(`(?<![\\p{L}\\d])(${NAMES.map((n) => n.replace(/[\\+.]/g, '\\$&')).join('|')})(?![\\p{L}\\d])`, 'gu');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH = new RegExp(`\\b(${MONTHS.join('|')}) \\d{4}\\b`, 'g');

const sorted = (list) => [...list].sort();
const all = (text, re, pick = 0) => sorted([...text.matchAll(re)].map((m) => m[pick]));

/** What in a translation differs from its source and may not: [problem]. */
export function checkTranslation(source, text) {
  if (typeof text !== 'string' || !text.trim()) return ['is empty'];
  const problems = [];
  const same = (what, a, b) => { if (a.join('\u0000') !== b.join('\u0000')) problems.push(`${what}: the English has ${a.join(' ') || 'none'}, the translation ${b.join(' ') || 'none'}`); };
  same('placeholders', all(source, /\{[a-z]\w*\}/gi), all(text, /\{[a-z]\w*\}/gi));
  // A formula's or a code span's "<" opens no tag; both are compared below.
  const prose = (x) => x.replace(/`[^`]*`|(?<!\\)\$[^$]*\$/g, ' ');
  same('tags', all(prose(source), /<[^>]*>?/g), all(prose(text), /<[^>]*>?/g));
  same('code', all(source, /`[^`]*`/g), all(text, /`[^`]*`/g));
  same('formulas', all(source, /(?<!\\)\$[^$]*\$/g), all(text, /(?<!\\)\$[^$]*\$/g));
  same('links', all(source, /\]\(([^)]*)\)/g, 1), all(text, /\]\(([^)]*)\)/g, 1));
  same('references', all(source, CITED), all(text, CITED));
  // Digits only, so that a language may write 1,200 its own way.
  const numbers = (s) => sorted((s.replace(/<[^>]*>|`[^`]*`|\$[^$]*\$|\]\([^)]*\)/g, ' ').match(/\d(?:[.,\u00a0\u202f]?\d)*/g) ?? []).map((n) => n.replace(/\D/g, '')));
  // A language may write the month of a date as a number.
  const wrote = numbers(text);
  for (const [, month] of source.matchAll(MONTH)) {
    const at = wrote.indexOf(String(MONTHS.indexOf(month) + 1));
    if (at >= 0 && wrote.length > numbers(source).length) wrote.splice(at, 1);
  }
  same('numbers', numbers(source), wrote);
  const words = (s) => prose(s).split(/<[^>]*>/).join(' ');
  const kept = words(text);
  for (const [name] of words(source).matchAll(NAME)) if (!kept.includes(name)) problems.push(`the name ${name} is gone`);
  if (/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/.test(text)) problems.push('holds a bidirectional override or an invisible character');
  if (/"/.test(kept) && !source.includes('"')) problems.push('holds a straight double quote; use the language’s own quotation marks');
  return [...new Set(problems)];
}

/** One language's catalogue from its files, [[name, object]]; problems are
    added to `errors`. */
export function readCatalogue(language, files, errors) {
  const strings = new Map();
  const at = new Map();
  const forms = new Set(new Intl.PluralRules(language.tag).resolvedOptions().pluralCategories);
  for (const [name, entries] of files) {
    for (const [source, value] of Object.entries(entries)) {
      const where = `${name}: "${source.length > 60 ? `${source.slice(0, 60)}…` : source}"`;
      if (strings.has(source)) errors.push(`${where} is also in ${at.get(source)}`);
      if (typeof value === 'string') errors.push(...checkTranslation(source, value).map((p) => `${where}: ${p}`));
      else {
        if (!source.includes('{n}') || typeof value?.other !== 'string') { errors.push(`${where}: a translation is a text, or for a count an object of plural forms with "other"`); continue; }
        for (const [form, text] of Object.entries(value)) {
          if (!forms.has(form)) errors.push(`${where}: ${language.name} has no plural form "${form}"`);
          // "one" or "two" may say the number in a word.
          const said = ['zero', 'one', 'two'].includes(form) && !text.includes('{n}') ? `${text}{n}` : text;
          errors.push(...checkTranslation(source, said).map((p) => `${where} (${form}): ${p}`));
        }
      }
      strings.set(source, value);
      at.set(source, name);
    }
  }
  return { strings, used: new Set(), values: new Set([...strings.values()].filter((v) => typeof v === 'string')) };
}

/** Problems with content/i18n/languages.json; `pages` are the English pages. */
export function checkLanguages(list, pages) {
  const errors = [];
  const dirs = new Set();
  for (const l of list) {
    if (!/^[a-z]{2,3}(-[a-z]+)?$/.test(l.dir ?? '') || dirs.has(l.dir)) errors.push(`${JSON.stringify(l.dir)}: dir is a language code of its own`);
    dirs.add(l.dir);
    for (const k of ['tag', 'hreflang', 'og', 'name']) if (typeof l[k] !== 'string' || !l[k]) errors.push(`${l.dir}: ${k} is required`);
    for (const p of l.pages ?? []) if (!pages.includes(p) || p === '404.html') errors.push(`${l.dir}: ${p} is not a page that can be translated`);
    if (!l.pages?.includes('index.html')) errors.push(`${l.dir}: a language starts with its index.html`);
  }
  return errors;
}

/** The languages a page is published in, English first; just English gives
    none, since there is nothing to choose. */
export function languagesOf(path, languages) {
  const others = languages.filter((l) => l.pages.includes(path));
  return others.length ? [ENGLISH, ...others] : [];
}
