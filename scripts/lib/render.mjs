/* Page rendering, at build time: the page shell every page shares, and the
   scheme pages and schemes index made from manifests. Output is static HTML;
   the browser runs no template code. All text arrives through markup.mjs and
   all diagrams through figure.mjs. */

import { escapeHtml as esc, inline, blocks } from './markup.mjs';
import { renderFigure, legendHtml } from './figure.mjs';
import { ICONS, iconSymbol } from './figures/icons.mjs';
import { MARKERS } from './figures/common.mjs';
import { STATUSES, CONTENT_STATUSES, INTERACTIVE } from './schema.mjs';
import { t, plural, translateContent, currentLanguage, languagesOf, languageLinks } from './i18n.mjs';

export const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'; upgrade-insecure-requests";

/* The header is the logo (the way home) and these, nothing else: the
   theme toggle is in the footer and the reading level on the pages that
   have two. */
const NAV = [
  { key: 'start', href: 'start.html', label: 'Start here', short: 'Start' },
  { key: 'schemes', href: 'schemes/index.html', label: 'Schemes' },
  { key: 'concepts', href: 'concepts/index.html', label: 'Concepts' },
  { key: 'how', href: 'how-it-works.html', label: 'How Assay works', short: 'Assay' },
];

/** An icon of the site's set (scripts/lib/figures/icons.mjs) on the page:
    decoration beside words that say the same. It refers to the icon's
    symbol in the page's sheet. */
export function iconHtml(name, size = 24) {
  if (!Object.hasOwn(ICONS, name)) throw new Error(`no icon ${name}`);
  return `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

/** The page's sheet: each icon and arrowhead its body refers to, drawn
    once. An icon used forty times on a scheme page costs one drawing and
    forty short references. Empty when the body refers to none. */
export function sheet(body) {
  const icons = [...new Set([...body.matchAll(/ href="#i-([a-z-]+)"/g)].map((m) => m[1]))].sort();
  const markers = Object.keys(MARKERS).filter((id) => body.includes(`url(#${id})`));
  if (!icons.length && !markers.length) return '';
  return `    <svg class="sheet" width="0" height="0" aria-hidden="true"><defs>${markers.map((id) => MARKERS[id]).join('')}${icons.map(iconSymbol).join('')}</defs></svg>\n`;
}

/** The Plain/Precise switch, on a page with precise layers. It shows with
    script (the stylesheet reveals it under .js, so nothing moves when the
    script runs); without script each layer opens by hand. */
export function readingLevelHtml() {
  return `<div id="reading-level" class="reading-level" role="group" aria-label="${esc(t('Reading level'))}">
            <span class="reading-level-label">${t('Read it')}</span>
            <span class="segmented"><button type="button" class="toggle" data-level="plain" aria-pressed="true">${t('Plain')}</button><button type="button" class="toggle" data-level="precise" aria-pressed="false">${t('Precise')}</button></span>
          </div>`;
}

export const githubTree = (repo, commit) => `https://github.com/${repo}/tree/${commit}`;
export const githubBlob = (repo, commit, path, line) => `https://github.com/${repo}/blob/${commit}/${path}${line ? `#L${line}` : ''}`;

/** A page's path from the site root, in a language. */
export const inLanguage = (language, path) => (language.dir ? `${language.dir}/${path}` : path);

/** The address a page is published at: a folder's index.html is the folder.
    `path` is the page's path within its language. */
export function pageUrl(site, path, language = currentLanguage()) {
  return new URL(inLanguage(language, path).replace(/(^|\/)index\.html$/, '$1'), site.url).href;
}

/** The breadcrumb of a page in a section, marked up as schema.org's
    BreadcrumbList so a search result can show it. Microdata on the visible
    links: a JSON-LD block would be an inline script, which no page has.
    `label` is HTML. */
export function breadcrumb(section, label) {
  const li = (position, inner, attrs = '') => `<li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem"${attrs}>${inner}<meta itemprop="position" content="${position}"></li>`;
  return `<nav class="breadcrumb" aria-label="${esc(t('Breadcrumb'))}"><ol itemscope itemtype="https://schema.org/BreadcrumbList">${li(1, `<a href="index.html" itemprop="item"><span itemprop="name">${section}</span></a>`)}${li(2, `<span itemprop="name">${label}</span>`, ' aria-current="page"')}</ol></nav>`;
}

/** The line above a scheme's name: its family, as a post-quantum scheme. */
export function familyLine(family) {
  return `Post-quantum ${/^[A-Z][a-z]/.test(family) ? family[0].toLowerCase() + family.slice(1) : family}`;
}

/** The language menu, on a page published in more than one: a control of its
    own under the header (which holds the logo, the navigation and the theme
    switch alone). It works without script. A translated page says there what
    it is and where the English original is. */
function languageBar(path, languages) {
  const here = currentLanguage();
  const choices = languagesOf(path, languages);
  if (!choices.length) return '';
  const up = '../'.repeat(path.split('/').length - 1 + (here.dir ? 1 : 0));
  const link = (l, label, more = '') => `<a href="${up}${inLanguage(l, path)}" hreflang="${l.hreflang}" lang="${l.tag}"${more}>${label}</a>`;
  const note = here.dir ? `<p class="translation-note">${t('Machine translation, not yet checked by a fluent reader. If in doubt, trust the original:')} ${link(choices[0], 'English')}</p>` : '';
  return `  <nav class="languages" aria-label="${esc(t('Language'))}">
    <div class="container">
      ${note}<details class="language-menu"><summary><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3.6 6 3.6 9S15 18 12 21c-3-3-3.6-6-3.6-9S9 6 12 3z" fill="none" stroke="currentColor" stroke-width="1.6"/></svg><span class="visually-hidden">${t('Language')}: </span>${here.name}</summary>
        <ul>${choices.map((l) => `<li>${link(l, l.name, l.dir === here.dir ? ' aria-current="true"' : '')}</li>`).join('')}</ul></details>
    </div>
  </nav>
`;
}

/** The shell around every page, in the language being rendered.
    root      the path from this page to its language's root: relative ('',
              '../'), or the site's absolute path for a page served at any
              depth (404)
    path      the page's own path within its language
    languages content/i18n/languages.json
    site      content/site.json; versions: asset versions (assets.mjs) */
export function page({ root, path, title, description, current, body, library, site, versions, languages = [], noindex = false }) {
  const nav = NAV.map((n) => `          <li><a href="${root}${n.href}"${n.key === current ? ' aria-current="page"' : ''}>${n.short ? `<span class="nav-long">${t(n.label)}</span><span class="nav-short">${t(n.short)}</span>` : t(n.label)}</a></li>`).join('\n');
  const { repository, commit } = library.assay;
  const language = currentLanguage();
  const v = (asset) => `${language.dir ? '../' : ''}${root}${asset}?v=${versions[asset]}`;
  const alternates = languagesOf(path, languages).map((l) => `
  <link rel="alternate" hreflang="${l.hreflang}" href="${esc(pageUrl(site, path, l))}">${l.dir ? '' : `
  <link rel="alternate" hreflang="x-default" href="${esc(pageUrl(site, path, l))}">`}`).join('');
  const image = new URL(site.image.path, site.url).href;
  const social = noindex
    ? '  <meta name="robots" content="noindex">'
    : `  <link rel="canonical" href="${esc(pageUrl(site, path))}">${alternates}
  <meta property="og:type" content="website">
  <meta property="og:locale" content="${language.og}">
  <meta property="og:site_name" content="${esc(t(site.name))}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(pageUrl(site, path))}">
  <meta property="og:image" content="${esc(image)}">
  <meta property="og:image:width" content="${site.image.width}">
  <meta property="og:image:height" content="${site.image.height}">
  <meta property="og:image:alt" content="${esc(t(site.image.alt))}">
  <meta name="twitter:card" content="summary_large_image">`;
  // Google Search Console reads the owner's token from the home page only.
  const verification = path === 'index.html' && !language.dir && site.googleVerification ? `  <meta name="google-site-verification" content="${esc(site.googleVerification)}">\n` : '';
  return `<!DOCTYPE html>
<html lang="${language.tag}"${language.rtl ? ' dir="rtl"' : ''}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="${CSP}">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="#fbfaf7">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
${verification}${social}
  <link rel="icon" href="${v('favicon.png')}" type="image/png" sizes="64x64">
  <link rel="icon" href="${v('favicon.svg')}" type="image/svg+xml">
  <link rel="apple-touch-icon" href="${v('apple-touch-icon.png')}">
  <link rel="stylesheet" href="${v('css/assay.css')}">
  <script src="${v('js/theme.js')}"></script>
  <script type="module" src="${v('js/app.js')}"></script>
</head>
<body>
  <a class="skip-link" href="#main">${t('Skip to content')}</a>
  <header class="site-header">
    <div class="container">
      <a class="brand" href="${root}index.html"><img class="brand-logo on-light" src="${v('images/logo-light.png')}" alt="${esc(t('Assay, explained: overview'))}" width="77" height="120"><img class="brand-logo on-dark" src="${v('images/logo-dark.png')}" alt="${esc(t('Assay, explained: overview'))}" width="77" height="120"></a>
      <nav class="site-nav" aria-label="${esc(t('Main'))}">
        <ul>
${languageLinks(nav, path)}
        </ul>
      </nav>
      <button id="theme-toggle" class="toggle theme-toggle" type="button" aria-pressed="false" aria-label="${esc(t('Dark theme'))}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="currentColor"/></svg></button>
    </div>
  </header>
${languageBar(path, languages)}  <main id="main">
${sheet(body)}${languageLinks(body.trimEnd(), path)}
  </main>
  <footer class="site-footer">
    <div class="container">
      <p>${t('Post-quantum cryptography and digital signature schemes, explained simply, in plain English and pictures, for beginners and experts.')} ${t('A companion to {assay}, machine-checked cryptographic reference specifications in Lean 4. Assay results are cited with their declaration and status as of Assay commit {commit}, from published sources only.', {
    assay: `<a href="https://github.com/${repository}" rel="noopener noreferrer">Assay</a>`,
    commit: `<a href="${githubTree(repository, commit)}" rel="noopener noreferrer"><code>${commit.slice(0, 7)}</code></a>`,
  })}</p>
      <p>${t('No scripts, fonts or data from other sites.')} ${t('<a href="https://github.com/swva-technologies/assay-web" rel="noopener noreferrer">Source</a> under the GNU GPL v3.')}</p>
    </div>
  </footer>
</body>
</html>
`;
}

export function statusChip(status) {
  return `<span class="status status-${status}">${t(STATUSES[status])}</span>`;
}

/** Text from Assay's API table: escaped, with its code spans as code. */
const tableText = (text) => esc(t(text)).replace(/`([^`]+)`/g, '<code>$1</code>');

/** What Assay's own table says, when it says more than the chip: its
    qualifier ("Proved (worst case)"), or that a cited name is a definition. */
function surfaceNote(claim) {
  const entries = Object.entries(claim.surface ?? {}).filter(([d, text]) => text !== STATUSES[claim.status] && !(claim.definitions ?? []).includes(d));
  if (!entries.length) return '';
  const texts = [...new Set(entries.map(([, text]) => text))];
  const short = (d) => d.split('.').pop();
  const body = texts.length === 1 && entries.length === Object.keys(claim.surface).length - (claim.definitions ?? []).length
    ? tableText(texts[0])
    : texts.map((text) => `${tableText(text)} (${entries.filter(([, x]) => x === text).map(([d]) => `<code>${esc(short(d))}</code>`).join(', ')})`).join('; ');
  return `<br><span class="table-status">${t('Assay’s table: {text}', { text: body })}</span>`;
}

/** One claim as a list item. `source` is { repository, commit }. */
export function claimItem(key, claim, source) {
  const decls = claim.declarations.map((d) => {
    const line = claim.lines?.[d];
    const kind = (claim.definitions ?? []).includes(d) ? ` <span class="decl-kind">${t('(definition)')}</span>`
      : (claim.supporting ?? []).includes(d) ? ` <span class="decl-kind">${t('(supporting)')}</span>` : '';
    return `<a class="decl" href="${esc(githubBlob(source.repository, source.commit, claim.module, line))}" rel="noopener noreferrer">${esc(d)}</a>${kind}`;
  }).join(', ');
  return `<li data-claim="${esc(key)}">${statusChip(claim.status)}<div><span class="decl-list">${decls}</span> <span class="decl-module">(${source.label ? `${esc(source.label)}, ` : ''}<code>${esc(claim.module)}</code>)</span><br>${inline(t(claim.statement))}${surfaceNote(claim)}</div></li>`;
}

/** Fill every <li data-claim="id"></li> of a hand-written page from the library. */
export function stampClaims(html, library) {
  const source = library.assay;
  return html.replace(/<li data-claim="([\w-]+)">[\s\S]*?<\/li>/g, (whole, id) => {
    const claim = library.claims[id];
    if (!claim) throw new Error(`unknown claim ${id}`);
    return claimItem(id, claim, source);
  });
}

/** A declarative figure: drawn at 1:1 inside a frame that scrolls sideways
    when the figure is wider than the column, then the legend of the roles it
    uses, then the caption. `legend: false` leaves the legend to the page,
    which then gives one for several figures (a story's steps). */
export function figureHtml(spec, id, caption, { legend = true } = {}) {
  const key = legend ? legendHtml(spec) : '';
  return `<figure class="figure" id="${id}">
            <div class="figure-scroll">
${renderFigure(spec, id)}
            </div>${key ? `
            ${key}` : ''}${caption ? `
            <figcaption>${inline(caption)}</figcaption>` : ''}
          </figure>`;
}

export function interactiveHtml(name) {
  return `<figure class="interactive" data-figure="${esc(name)}">
            <p class="readout">${t('Interactive figure: {what}. It needs JavaScript; the text below explains the same thing.', { what: esc(t(INTERACTIVE[name])) })}</p>
          </figure>`;
}

export const commitLink = (commit) => `<a href="https://github.com/swva-technologies/assay-web/tree/${esc(commit)}" rel="noopener noreferrer"><code>${esc(commit.slice(0, 7))}</code></a>`;

/** Who reviewed a written block, and the text they read; or that nobody has. */
export function reviewLine(r) {
  return r
    ? `<p class="provenance review">${t('Reviewed by {who} on {date}, as of {commit}.', { who: esc(r.by), date: esc(r.date), commit: commitLink(r.commit) })}</p>`
    : `<p class="provenance review">${t('Not yet reviewed.')}</p>`;
}

export function errataHtml(m) {
  const items = m.errata.map((e) => `<li><time datetime="${esc(e.date)}">${esc(e.date)}</time>${e.block ? ` (<a href="#${esc(e.block)}">${inline(m.blocks.find((b) => b.id === e.block).title)}</a>)` : ''}: ${inline(e.text)}</li>`).join('\n');
  return `<section aria-labelledby="corrections">
          <h2 id="corrections">Corrections</h2>
          <p>Errors found after this page was published, and what was changed.</p>
          <ul>
${items}
          </ul>
        </section>`;
}

/** One building block of a scheme, or one section of a concept page:
    figure, review line, plain layer, precise layer with its source, and
    what Assay proves or checks. `claims` are rendered claim items; `source`
    the line under the precise layer; `note` an optional line under the
    title (the concept a block builds on). */
function sectionHtml({ b, index, claims, source, review, note = '' }) {
  const precise = b.precise
    ? `<details class="precise" id="${b.id}-precise">
            <summary>Precisely</summary>
            ${blocks(b.precise)}
            ${source}
          </details>`
    : '';
  return `<article class="block${b.status === 'outline' ? ' stub' : ''}" id="${b.id}" aria-labelledby="${b.id}-title">
          <h3 id="${b.id}-title"><span class="block-number">${String(index + 1).padStart(2, '0')}</span> ${inline(b.title)}${b.status === 'outline' ? ' <span class="status status-planned">Outline</span>' : ''}</h3>
          ${note}
          ${b.figure ? figureHtml(b.figure, `${b.id}-figure`, b.figureCaption) : ''}
          ${b.interactive ? interactiveHtml(b.interactive) : ''}
          ${b.status === 'written' ? review : ''}
          <div class="plain">${blocks(b.plain)}</div>
          ${precise}
          <div class="in-assay">
            <h4>What Assay proves or checks about it</h4>
            ${claims.length ? `<ul class="claims">${claims.join('')}</ul>` : '<p class="provenance">No Assay result is cited for this block yet.</p>'}
          </div>
        </article>`;
}

function blockHtml(m, b, index, library, concepts) {
  const sources = { assay: library.assay, ...(m.sources ?? {}) };
  const claims = (b.claims ?? []).map((c, j) => (typeof c === 'string'
    ? claimItem(`assay:${c}`, library.claims[c], library.assay)
    : claimItem(`${m.id}:${b.id}:${j}`, c, sources[c.source])));
  const concept = b.concept ? concepts.get(b.concept) : null;
  return sectionHtml({
    b, index, claims,
    source: b.specRef ? `<p class="provenance">Specification: ${inline(b.specRef)}</p>` : '',
    review: reviewLine(b.reviewed ?? m.provenance.reviewed),
    note: concept ? `<p class="builds-on">Builds on <a href="../concepts/${esc(concept.id)}.html">${inline(concept.title)}</a>, explained on its own page.</p>` : '',
  });
}

export function parametersHtml(t, heading = true) {
  const head = t.columns.map((c) => `<th scope="col">${esc(c.label)}</th>`).join('');
  const rows = t.rows.map((r) => `<tr>${t.columns.map((c, i) => (i === 0 ? `<th scope="row">${esc(r[c.key])}</th>` : `<td>${esc(r[c.key])}</td>`)).join('')}</tr>`).join('\n');
  const table = `<div class="table-wrap"><table>
            <caption class="visually-hidden">${inline(t.caption)}</caption>
            <thead><tr>${head}</tr></thead>
            <tbody>
${rows}
            </tbody>
          </table></div>
          <p class="provenance">${inline(t.caption)}</p>`;
  return heading ? `<section aria-labelledby="parameters">
          <h2 id="parameters">Parameter sets</h2>
          ${table}
        </section>` : table;
}

function provenanceHtml(m) {
  const entries = Object.entries(m.sources ?? {}).map(([k, s]) => `<li><code>${esc(k)}</code>: <a href="${esc(githubTree(s.repository, s.commit))}" rel="noopener noreferrer">${esc(s.repository)} at <code>${s.commit.slice(0, 7)}</code></a></li>`).join('');
  const sources = entries ? `<dd><ul class="plain-list">${entries}</ul></dd>` : '';
  const written = m.blocks.filter((b) => b.status === 'written');
  const reviewedBlocks = written.filter((b) => b.reviewed).length;
  const reviewed = m.provenance.reviewed
    ? `<dd>The whole page: ${esc(m.provenance.reviewed.by)}, ${esc(m.provenance.reviewed.date)}, as of ${commitLink(m.provenance.reviewed.commit)}</dd>`
    : `<dd>${written.length ? `${reviewedBlocks} of ${written.length} written blocks` : 'Not yet reviewed'}</dd>`;
  return `<section aria-labelledby="provenance" class="provenance">
          <h2 id="provenance">Where this page comes from</h2>
          <dl>
            <dt>Specification</dt><dd><a href="${esc(m.specification.url)}" rel="noopener noreferrer">${esc(m.specification.title)}</a>, version ${esc(m.specification.version)}, ${esc(m.specification.date)}</dd>
            <dt>Written by</dt><dd>${esc(m.provenance.author)}</dd>
            <dt>Reviewed</dt>${reviewed}
            ${sources ? `<dt>Other sources</dt>${sources}` : ''}
            <dt>Manifest</dt><dd><a href="https://github.com/swva-technologies/assay-web/blob/main/content/schemes/${esc(m.id)}.json" rel="noopener noreferrer"><code>content/schemes/${esc(m.id)}.json</code></a></dd>
          </dl>
        </section>`;
}

export function schemePage(m, library, concepts = new Map()) {
  const toc = [
    ['overview', 'Overview'],
    ...(m.parameters ? [['parameters', 'Parameter sets']] : []),
    ['blocks', 'Building blocks'],
    ...(m.limits ? [['limits', 'What this page does not claim']] : []),
    ...(m.errata?.length ? [['corrections', 'Corrections']] : []),
    ['provenance', 'Where this page comes from'],
  ];
  const blockToc = m.blocks.map((b) => `<li><a href="#${b.id}">${inline(b.title)}</a></li>`).join('');
  const body = `    <div class="container">
      ${breadcrumb(t('Schemes'), esc(m.name))}
      <header class="page-head">
        <p class="eyebrow">${inline(familyLine(m.family))}</p>
        <h1>${esc(m.name)}</h1>
        <p class="lede">${inline(m.summary)}</p>
        <p><span class="status status-planned">${CONTENT_STATUSES[m.contentStatus]}</span> <span class="provenance">${inline(m.standardisation)}</span></p>
        ${m.blocks.some((x) => x.precise) ? readingLevelHtml() : ''}
      </header>
      <div class="with-toc">
        <nav class="toc" aria-label="On this page">
          <ol>
            ${toc.map(([id, label]) => `<li><a href="#${id}">${label}</a>${id === 'blocks' ? `<ol>${blockToc}</ol>` : ''}</li>`).join('\n            ')}
          </ol>
        </nav>
        <div>
        <section aria-labelledby="overview">
          <h2 id="overview">Overview</h2>
          ${blocks(m.overview.text)}
          ${m.overview.figure ? figureHtml(m.overview.figure, 'overview-figure', m.overview.figureCaption) : ''}
        </section>
        ${m.parameters ? parametersHtml(m.parameters) : ''}
        <section aria-labelledby="blocks">
          <h2 id="blocks">Building blocks</h2>
          <p>Each block says what it is for in plain words. Open <em>Precisely</em> for the exact statement, or switch the whole page with <em>Precise</em> under its title.</p>
          ${m.blocks.map((b, i) => blockHtml(m, b, i, library, concepts)).join('\n')}
        </section>
        ${m.limits ? `<section aria-labelledby="limits"><h2 id="limits">What this page does not claim</h2><div class="callout callout-warn">${blocks(m.limits)}</div></section>` : ''}
        ${m.errata?.length ? errataHtml(m) : ''}
        ${provenanceHtml(m)}
        </div>
      </div>
    </div>`;
  return body;
}

/** A map's evidence in one line: "13 blocks; 10 goals: 8 proved, 1 checked, 1 no evidence". */
export function mapCountsText(c) {
  const parts = [['proved', '{n} proved'], ['assumption', '{n} proved under assumption'], ['checked', '{n} checked'], ['tested', '{n} tested'], ['stated', '{n} stated, not proved'], ['none', '{n} no evidence'], ['fails', '{n} fail']]
    .map(([v, w]) => [c.by(v), w]).filter(([n]) => n > 0).map(([n, w]) => plural(n, w, w));
  const goals = plural(c.goals, '{n} goals', '{n} goals');
  return `${plural(c.blocks, '{n} blocks', '{n} blocks')}${t('; ')}${goals}${parts.length ? `${t(': ')}${parts.join(t(', '))}` : ''}`;
}

/** The icons of a scheme's blocks, each once, in map order: a strip on its
    card that shows what the scheme is built from. Decoration: the page the
    card leads to names every block. */
function blockIcons(m, max = 8) {
  const icons = [...new Set((m.blocks ?? []).map((x) => x.icon).filter(Boolean))].filter((i) => i !== m.map?.icon).slice(0, max);
  return icons.length ? `<p class="card-strip" aria-hidden="true">${icons.map((i) => iconHtml(i, 20)).join('')}</p>` : '';
}

const cardHead = (icon, title) => `<div class="card-head">${icon ? `<span class="block-icon">${iconHtml(icon)}</span>` : ''}<h3>${title}</h3></div>`;

export function schemeCards(manifests, prefix) {
  return `<div class="grid grid-3">
${manifests.map((m) => `          <a class="card-link" href="${prefix}${m.id}.html"><div class="card card-pictured">${cardHead(m.map?.icon, esc(m.name))}<p>${inline(t(m.summary))}</p>${blockIcons(m)}<p><span class="status status-planned">${t(CONTENT_STATUSES[m.contentStatus])}</span></p>${m.counts ? `<p class="provenance">${mapCountsText(m.counts)}</p>` : ''}</div></a>`).join('\n')}
        </div>`;
}

export function schemesIndex(manifests) {
  const rows = manifests.map((m) => `<tr><th scope="row"><a href="${m.id}.html">${m.map?.icon ? `${iconHtml(m.map.icon, 20)} ` : ''}${esc(m.name)}</a></th><td data-label="${esc(t('Family'))}">${inline(t(m.family))}</td><td data-label="${esc(t('Standardisation'))}">${inline(t(m.standardisation))}</td><td data-label="${esc(t('Building blocks'))}">${t('{n} ({written} written)', { n: m.blocks.length, written: m.blocks.filter((b) => b.status === 'written').length })}</td></tr>`).join('\n');
  return `    <div class="container">
      <header class="page-head">
        <h1>${t('Schemes')}</h1>
        <p class="lede">${t('Each page shows one post-quantum signature scheme in pictures, then every building block, in plain words and precisely, with what Assay proves or checks about it. Every page is made from a map in this repository, so scheme authors can submit their own.')}</p>
      </header>
      ${schemeCards(manifests, '')}
      <h2>${t('At a glance')}</h2>
      <div class="table-wrap"><table class="stacked">
        <thead><tr><th scope="col">${t('Scheme')}</th><th scope="col">${t('Family')}</th><th scope="col">${t('Standardisation')}</th><th scope="col">${t('Building blocks')}</th></tr></thead>
        <tbody>
${rows}
        </tbody>
      </table></div>
      <h2>${t('Submitting a scheme')}</h2>
      <p>${t('A scheme page is a JSON manifest under <code>content/schemes/</code>, checked by the build and reviewed before it is published. Its text is plain text with a few marks, its diagrams are boxes and arrows the site draws itself, and every result it cites names a declaration in a public repository at a fixed commit, which the build checks. See <a href="https://github.com/swva-technologies/assay-web/blob/main/docs/SCHEME_MANIFEST.md" rel="noopener noreferrer">the manifest format</a> and <a href="../figures.html">the figure gallery</a>.')}</p>
    </div>`;
}

/** A concept's specRef, with each [key] written as a link to that reference. */
function sourceLine(c, specRef) {
  const linked = specRef.replace(/\[([a-z][a-z0-9-]*)\](?!\()/g, (_, key) => {
    const r = c.references[key];
    return `[${r.label.replace(/[\\`*$[\]]/g, '\\$&')}](${r.url})`;
  });
  return `<p class="provenance">${t('Source: {what}', { what: inline(linked) })}</p>`;
}

/** The scheme blocks that build on a concept: [{ m, b }]. */
export function conceptUsers(concept, manifests) {
  return manifests.flatMap((m) => m.blocks.filter((b) => b.concept === concept.id).map((b) => ({ m, b })));
}

/** One section of a concept page, picture first: its number and title, the
    lead (the section in one plain sentence), then the picture (a figure,
    an interactive figure, or both) beside the plain text, the precise layer
    one tap away, and what Assay proves or checks. */
function conceptSection(c, s, index, library) {
  const claims = (s.claims ?? []).map((id) => claimItem(`assay:${id}`, library.claims[id], library.assay));
  const precise = s.precise
    ? `<details class="precise" id="${s.id}-precise">
            <summary>${t('Precisely')}</summary>
            ${blocks(s.precise)}
            ${s.specRef ? sourceLine(c, s.specRef) : ''}
          </details>`
    : '';
  const picture = `${s.figure ? figureHtml(s.figure, `${s.id}-figure`, s.figureCaption) : ''}${s.interactive ? interactiveHtml(s.interactive) : ''}`;
  const text = `<div class="block-text"><div class="plain">${blocks(s.plain)}</div>
          ${precise}
          ${s.status === 'written' ? reviewLine(s.reviewed ?? c.provenance.reviewed) : ''}</div>`;
  return `<article class="block concept-section${s.status === 'outline' ? ' stub' : ''}" id="${s.id}" aria-labelledby="${s.id}-title">
          <h2 class="section-title" id="${s.id}-title"><span class="step-n">${index + 1}</span> ${inline(s.title)}${s.status === 'outline' ? ` <span class="status status-planned">${t('Outline')}</span>` : ''}</h2>
          ${s.lead ? `<p class="section-lead">${inline(s.lead)}</p>` : ''}
          ${picture ? `<div class="block-how"><div class="block-picture">${picture}</div>${text}</div>` : text}
          <div class="in-assay">
            <h3>${t('What Assay proves or checks about it')}</h3>
            ${claims.length ? `<ul class="claims">${claims.join('')}</ul>` : `<p class="provenance">${t('No Assay result is cited for this section yet.')}</p>`}
          </div>
        </article>`;
}

export function conceptPage(concept, library, manifests) {
  // References keep their own titles, and names of people stay as written.
  const c = { ...concept, ...translateContent({ title: concept.title, summary: concept.summary, intro: concept.intro, sections: concept.sections, limits: concept.limits }) };
  const users = conceptUsers(c, manifests);
  const toc = [
    ...c.sections.map((s, i) => [s.id, `${i + 1} ${s.title}`]),
    ...(users.length ? [['used-by', t('In the schemes')]] : []),
    ...(c.limits ? [['limits', t('Limits')]] : []),
    ['provenance', t('Sources')],
  ];
  const written = c.sections.filter((s) => s.status === 'written');
  const reviewed = c.provenance.reviewed
    ? `<dd>${t('The whole page: {who}, {date}, as of {commit}', { who: esc(c.provenance.reviewed.by), date: esc(c.provenance.reviewed.date), commit: commitLink(c.provenance.reviewed.commit) })}</dd>`
    : `<dd>${written.length ? t('{n} of {m} written sections', { n: written.filter((s) => s.reviewed).length, m: written.length }) : t('Not yet reviewed')}</dd>`;
  // One <dd> for all of them: the list is a two-column grid, one term to a row.
  const refs = `<dd><ul class="plain-list"${currentLanguage().dir ? ' lang="en" dir="ltr"' : ''}>${Object.values(c.references).map((r) => `<li><a href="${esc(r.url)}" rel="noopener noreferrer">${esc(r.title)}</a>${r.version ? t(', version {v}', { v: esc(r.version) }) : ''}, ${esc(r.date)}</li>`).join('')}</ul></dd>`;
  return `    <div class="container">
      ${breadcrumb(t('Concepts'), inline(c.title))}
      <header class="page-head">
        <p class="eyebrow">${t('A concept in post-quantum cryptography')}</p>
        <h1>${c.icon ? `<span class="title-icon">${iconHtml(c.icon, 32)}</span> ` : ''}${inline(c.title)}</h1>
        <p class="lede">${inline(c.summary)}</p>
        ${c.sections.some((x) => x.precise) ? readingLevelHtml() : ''}
      </header>
      <nav class="page-jump" id="page-jump" aria-label="${esc(t('On this page'))}"><ul>${toc.map(([id, label]) => `<li><a href="#${id}">${inline(label)}</a></li>`).join('')}</ul></nav>
      <div class="concept-body">
        ${c.intro ? blocks(c.intro) : ''}
        ${c.sections.map((s, i) => conceptSection(c, s, i, library)).join('\n        ')}
        ${users.length ? `<section aria-labelledby="used-by">
          <h2 id="used-by">${t('Where the schemes use it')}</h2>
          <ul>
${users.map(({ m, b }) => `            <li><a href="../schemes/${esc(m.id)}.html#${esc(b.id)}">${t('{scheme}: {block}', { scheme: esc(m.name), block: inline(t(b.title)) })}</a></li>`).join('\n')}
          </ul>
        </section>` : ''}
        ${c.limits ? `<section aria-labelledby="limits"><h2 id="limits">${t('What this page does not claim')}</h2><div class="callout callout-warn">${blocks(c.limits)}</div></section>` : ''}
        <section aria-labelledby="provenance" class="provenance">
          <h2 id="provenance">${t('Where this page comes from')}</h2>
          <dl>
            <dt>${t('Sources')}</dt>${refs}
            <dt>${t('Written by')}</dt><dd>${esc(t(c.provenance.author))}</dd>
            <dt>${t('Reviewed')}</dt>${reviewed}
            <dt>${t('Content')}</dt><dd><a href="https://github.com/swva-technologies/assay-web/blob/main/content/concepts/${esc(c.id)}.json" rel="noopener noreferrer"><code>content/concepts/${esc(c.id)}.json</code></a></dd>
          </dl>
        </section>
      </div>
    </div>`;
}

export function conceptCards(concepts, prefix) {
  return `<div class="grid grid-3">
${concepts.map((c) => `          <a class="card-link" href="${prefix}${c.id}.html"><div class="card card-pictured">${cardHead(c.icon, inline(t(c.title)))}<p>${inline(t(c.summary))}</p></div></a>`).join('\n')}
        </div>`;
}

export function conceptsIndex(concepts, manifests) {
  const rows = concepts.map((c) => {
    const users = [...new Set(conceptUsers(c, manifests).map(({ m }) => m.name))];
    return `<tr><th scope="row"><a href="${c.id}.html">${c.icon ? `${iconHtml(c.icon, 20)} ` : ''}${inline(t(c.title))}</a></th><td>${users.length ? users.map(esc).join(t(', ')) : '—'}</td></tr>`;
  }).join('\n');
  return `    <div class="container">
      <header class="page-head">
        <h1>${t('Concepts')}</h1>
        <p class="lede">${t('Ideas several post-quantum signature schemes share get a page of their own, with a picture for every section. Each scheme’s building blocks link here instead of explaining the idea again.')}</p>
      </header>
      ${conceptCards(concepts, '')}
      <h2>${t('Which schemes use which')}</h2>
      <div class="table-wrap"><table>
        <thead><tr><th scope="col">${t('Concept')}</th><th scope="col">${t('Used by')}</th></tr></thead>
        <tbody>
${rows}
        </tbody>
      </table></div>
    </div>`;
}
