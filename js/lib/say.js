/* The words an interactive figure writes, in the page's language. The
   English text is the key, as in the build (docs/TRANSLATIONS.md); a
   language's strings are js/i18n/<dir>.js, which build.mjs writes from the
   same catalogues as the pages. A fixed table, so no path is ever built from
   the page. An English page loads none of them. */

const LANGUAGES = {
  'zh-Hans': () => import('../i18n/zh.js?v=af5a6cb919d7'),
  hi: () => import('../i18n/hi.js?v=4242e1b9a5bd'),
  es: () => import('../i18n/es.js?v=6f3a8b4c1b42'),
  ar: () => import('../i18n/ar.js?v=049c71eda37f'),
  fr: () => import('../i18n/fr.js?v=1b324a9cc813'),
  'pt-BR': () => import('../i18n/pt.js?v=4736868ef565'),
};

const lang = globalThis.document?.documentElement.lang || 'en';
// A module that imports this one runs once the strings are here.
const strings = Object.hasOwn(LANGUAGES, lang) ? (await LANGUAGES[lang]()).default : {};

// In a right-to-left sentence a value ("x^6 + x^4") keeps its own order.
const rtl = globalThis.document?.documentElement.dir === 'rtl';
const value = (v) => (rtl && typeof v === 'string' ? `\u2066${v}\u2069` : String(v));
const fill = (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (whole, k) => (Object.hasOwn(vars, k) ? value(vars[k]) : whole)) : text);

/** The text in the page's language, its {names} filled in. */
export const say = (text, vars) => fill(strings[text] ?? text, vars);

/** A count: sayCount(3, '{n} round', '{n} rounds'). */
export function sayCount(n, one, other, vars) {
  const found = strings[other] ?? { one, other };
  const text = typeof found === 'string' ? found : found[new Intl.PluralRules(strings[other] ? lang : 'en').select(n)] ?? found.other;
  return fill(text, { n, ...vars });
}
