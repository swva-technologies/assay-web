/* The inline text markup of content files: the only way text in a manifest
   becomes markup. Everything is escaped; the few constructs below are
   recognised and nothing else is, so a manifest can never carry HTML.

     `code`            <code>
     **strong**        <strong>
     *emphasis*        <em>
     $x^2 + 1$         <span class="math"> (text, shown as written)
     [text](https://…) <a rel="noopener noreferrer"> — https only
     [text](#anchor) or [text](page.html) — same-site, checked by the build

   A backslash escapes the next character. Constructs do not nest, except
   that link text may hold code. */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/** An href a manifest may use: https anywhere, or a relative same-site path. */
export function checkHref(href) {
  if (typeof href !== 'string' || href.length === 0 || href.length > 2048) return 'empty or too long';
  if (/[\u0000- \u007f-\u009f]/.test(href)) return 'control character or whitespace';
  if (/^https:\/\/[^/?#]+/i.test(href)) {
    try { new URL(href); return null; } catch { return 'not a URL'; }
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) return 'only https: links may leave the site';
  if (!/^(#[\w-]+|(\.\.\/)?[\w-]+(\/[\w-]+)*\.html(#[\w-]+)?)$/.test(href)) return 'relative links name an .html page of this site or an #anchor';
  return null;
}

function linkHtml(text, href, errors) {
  const problem = checkHref(href);
  if (problem) {
    errors.push(`link ${JSON.stringify(href)}: ${problem}`);
    return escapeHtml(text);
  }
  const external = href.startsWith('https://');
  return `<a href="${escapeHtml(href)}"${external ? ' rel="noopener noreferrer"' : ''}>${scan(text, errors, true, HTML_EMIT)}</a>`;
}

const HTML_EMIT = {
  text: (s) => escapeHtml(s),
  code: (s) => `<code>${escapeHtml(s)}</code>`,
  math: (s) => `<span class="math">${escapeHtml(s)}</span>`,
  strong: (s) => `<strong>${escapeHtml(s)}</strong>`,
  em: (s) => `<em>${escapeHtml(s)}</em>`,
  link: (text, href, errors) => linkHtml(text, href, errors),
};

// Plain text: what a reader sees, with no markup at all. Used where text
// goes into an attribute or an SVG <text> (escaped again by the caller).
const TEXT_EMIT = {
  text: (s) => s, code: (s) => s, math: (s) => s, strong: (s) => s, em: (s) => s,
  link: (text, href, errors) => {
    const problem = checkHref(href);
    if (problem) errors.push(`link ${JSON.stringify(href)}: ${problem}`);
    return scan(text, errors, true, TEXT_EMIT);
  },
};

function scan(source, errors, insideLink, emit) {
  if (typeof source !== 'string') {
    errors.push('text must be a string');
    return '';
  }
  // Bidirectional overrides and invisible format characters can make the
  // rendered text differ from what a reviewer reads in a diff.
  if (/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/.test(source)) errors.push('text contains a bidirectional override or invisible format character');
  let out = '';
  let i = 0;
  const n = source.length;
  const until = (close, from) => {
    for (let j = from; j < n; j += 1) {
      if (source[j] === '\\') { j += 1; continue; }
      if (source.startsWith(close, j)) return j;
    }
    return -1;
  };
  const unescape = (s) => s.replace(/\\(.)/g, '$1');
  while (i < n) {
    const c = source[i];
    if (c === '\\' && i + 1 < n) { out += emit.text(source[i + 1]); i += 2; continue; }
    if (c === '`') {
      const end = source.indexOf('`', i + 1);
      if (end > i) { out += emit.code(source.slice(i + 1, end)); i = end + 1; continue; }
    }
    if (c === '$') {
      const end = until('$', i + 1);
      if (end > i + 1) { out += emit.math(unescape(source.slice(i + 1, end))); i = end + 1; continue; }
    }
    if (c === '*' && source[i + 1] === '*') {
      const end = until('**', i + 2);
      if (end > i + 2) { out += emit.strong(unescape(source.slice(i + 2, end))); i = end + 2; continue; }
    }
    if (c === '*') {
      const end = until('*', i + 1);
      if (end > i + 1) { out += emit.em(unescape(source.slice(i + 1, end))); i = end + 1; continue; }
    }
    if (c === '[' && !insideLink) {
      const close = until('](', i + 1);
      const end = close > 0 ? source.indexOf(')', close + 2) : -1;
      if (close > 0 && end > close) {
        out += emit.link(source.slice(i + 1, close), source.slice(close + 2, end), errors);
        i = end + 1;
        continue;
      }
    }
    out += emit.text(c);
    i += 1;
  }
  return out;
}

// Text from a repository rather than from this site's content (a module's
// title): its markup is kept and its links are shown as their text, so no
// one but a reviewer of this site's content chooses where a link goes.
const UNLINKED_EMIT = { ...HTML_EMIT, link: (text, href, errors) => scan(text, errors, true, HTML_EMIT) };

/** Inline markup with every link shown as its text. */
export function inlineUnlinked(source, errors = []) {
  return scan(source, errors, false, UNLINKED_EMIT);
}

/** Render one string of inline markup. Pushes problems into `errors`. */
export function inline(source, errors = [], insideLink = false) {
  return scan(source, errors, insideLink, HTML_EMIT);
}

/** The same string as plain text: the constructs' text without their markup.
    Never HTML: escape it wherever it is written. */
export function plainText(source, errors = []) {
  return scan(source, errors, false, TEXT_EMIT);
}

/** A block of text: a string is a paragraph; { "list": [...] } a bulleted list;
    { "steps": [...] } a numbered one; { "note": "..." } a callout. */
export function blocks(items, errors = []) {
  if (!Array.isArray(items)) { errors.push('text blocks must be an array'); return ''; }
  return items.map((item) => {
    if (typeof item === 'string') return `<p>${inline(item, errors)}</p>`;
    if (item && Array.isArray(item.list)) return `<ul>${item.list.map((li) => `<li>${inline(li, errors)}</li>`).join('')}</ul>`;
    if (item && Array.isArray(item.steps)) return `<ol>${item.steps.map((li) => `<li>${inline(li, errors)}</li>`).join('')}</ol>`;
    if (item && typeof item.note === 'string') return `<div class="callout"><p>${inline(item.note, errors)}</p></div>`;
    errors.push(`unknown text block ${JSON.stringify(item)}`);
    return '';
  }).join('\n');
}
