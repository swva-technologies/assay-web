/* A map's page (plan §1.0, §1.1, §6): the starting state is the scheme's
   name, one line, and the map; every block is one step away, and every
   layer of a block one step further. Static HTML and SVG, complete without
   JavaScript; js/map.js adds focus on top of it. */

import { escapeHtml as esc, inline, inlineUnlinked, blocks, plainText as plain } from './markup.mjs';
import { CONTENT_STATUSES } from './schema.mjs';
import { BLOCK_KINDS, EDGE_TYPES } from './map.mjs';
import { layoutMap, LAYOUTS } from './map-layout.mjs';
import { claimItem, figureHtml, interactiveHtml, reviewLine, parametersHtml, errataHtml, commitLink, githubTree, githubBlob } from './render.mjs';

const verdictChip = (v) => `<span class="vchip vchip-${v.verdict}">${esc(v.label)}</span>`;
const tableText = (t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>');

export const EDGE_COLOURS = 8;

/** The colour of each block that edges leave, by block id: blocks in map
    order, each source the next of EDGE_COLOURS colours. A line takes its
    source's colour, and the source's box carries it as a stripe, so the
    lines leaving one block can be followed by colour; the edge's type stays
    in its dash pattern, and focus lights a block's lines whatever colour. */
export function sourceColours(model) {
  const sources = new Set(model.edges.map((e) => e.from));
  const out = new Map();
  for (const b of model.blocks) if (sources.has(b.id)) out.set(b.id, out.size % EDGE_COLOURS);
  return out;
}

/** One layout of the map as SVG. Boxes are links to their block, so the
    map works as a table of contents without script. */
export function mapSvg(model, name) {
  const L = layoutMap(model, name);
  const arrow = `${name}-arrow`;
  const colour = sourceColours(model);
  const used = [...new Set(colour.values())].sort((a, b) => a - b);
  const lanes = L.lanes.map((l) => `<g class="map-lane"><rect x="2" y="${l.y}" width="${L.width - 4}" height="${l.height}" rx="10"/><text class="map-lane-title" x="${LAYOUTS[name].pad + 4}" y="${l.y + 17}">${esc(plain(l.title))}</text></g>`).join('');
  const edges = L.edges.map((e) => `<path class="map-edge map-edge-${e.type}${e.reading ? ' map-edge-reading' : ''} map-c${colour.get(e.from)}" data-from="${e.from}" data-to="${e.to}" d="${e.d}" marker-end="url(#${arrow}-c${colour.get(e.from)})"/>`).join('');
  const boxes = model.blocks.map((b) => {
    const box = L.boxes.get(b.id);
    if (!box) return '';
    const { x, y, w, h, text } = box;
    const cx = x + 8;
    let ty = y + 8 + 13;
    const title = text.title.map((line, i) => `<tspan x="${cx}" y="${ty + i * 17}">${esc(line)}</tspan>`).join('');
    ty += text.title.length * 17 - 3;
    const kind = `<text class="map-kind" x="${cx}" y="${ty}">${esc(text.kind)}</text>`;
    ty += 14;
    const summary = `<text class="map-summary" x="${cx}">${text.summary.map((line, i) => `<tspan x="${cx}" y="${ty + i * 14}">${esc(line)}</tspan>`).join('')}</text>`;
    const label = `${plain(b.title)}, ${BLOCK_KINDS[b.kind].toLowerCase()}: ${b.summaryText}`;
    const stripe = colour.has(b.id) ? `<path class="map-stripe map-c${colour.get(b.id)}" d="M${x + 1.5} ${y + 6} V${y + h - 6}"/>` : '';
    // A screen reader hears the block's connections after its name: the
    // list in its Connections layer, which exists when an edge touches it.
    const linked = model.edges.some((e) => e.from === b.id || e.to === b.id) ? ` aria-describedby="${b.id}-links"` : '';
    return `<a class="map-node" href="#${b.id}" data-block="${b.id}" data-row="${box.row}" data-x="${x}" aria-label="${esc(label)}"${linked}><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/>${stripe}<text class="map-title">${title}</text>${kind}${summary}</a>`;
  }).join('');
  return `<svg class="map-svg map-${name}" viewBox="0 0 ${L.width} ${L.height}" width="${L.width}" height="${L.height}" role="group" aria-label="${esc(`Map of ${plain(model.title)}: its building blocks, lane by lane`)}"><defs>${used.map((c) => `<marker id="${arrow}-c${c}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path class="map-arrow map-c${c}" d="M0 0 10 5 0 10z"/></marker>`).join('')}</defs>${lanes}${edges}${boxes}</svg>`;
}

/** The map's text alternative: lanes as sentences, then edges. */
function outlineHtml(model) {
  const title = (id) => inline(model.blocks.find((b) => b.id === id).title);
  const lanes = model.lanes.map((lane) => {
    const bs = model.blocks.filter((b) => b.lane === lane.id);
    if (!bs.length) return '';
    return `<li>${inline(lane.title)}: ${bs.map((b) => `<a href="#${b.id}">${inline(b.title)}</a> (${esc(BLOCK_KINDS[b.kind].toLowerCase())}; ${esc(b.summaryText)})`).join('; ')}.</li>`;
  }).join('');
  const edges = model.edges.map((e) => `<li>${title(e.from)} ${esc(e.label)} ${title(e.to)}${e.reading ? ' (this page’s reading)' : ''}.</li>`).join('');
  return `<details class="map-outline"><summary>The map as text</summary><ul>${lanes}</ul>${edges ? `<ul>${edges}</ul>` : ''}</details>`;
}

function legendHtml(model) {
  const types = [...new Set(model.edges.map((e) => e.type))];
  const sample = (cls) => `<svg class="map-legend-line" viewBox="0 0 36 10" width="36" height="10" aria-hidden="true"><path class="map-edge ${cls}" d="M2 5 H34"/></svg>`;
  const items = types.map((t) => `<li>${sample(`map-edge-${t}`)} ${esc(EDGE_TYPES[t].label)}</li>`);
  if (model.edges.some((e) => e.reading)) items.push(`<li>${sample('map-edge-reading')} this page’s reading, not a cited theorem</li>`);
  return `<ul class="map-legend">${items.join('')}<li>A line starts at a block and its arrow points at the block it connects to; it has the colour of the stripe on the block it starts from. Point at or focus a block to see only its lines and neighbours.</li><li>Each box: the block, its kind, and what its goals’ evidence establishes.</li></ul>`;
}

/** One evidence item of a goal. */
function evidenceItem(e, library) {
  if (e.kind === 'theorem') return claimItem(`${e.label ? 'source' : 'assay'}:${e.ref}`, e.claim, { repository: e.repository, commit: e.commit, label: e.label });
  if (e.kind === 'check') {
    const rows = e.rows.map((r) => `<tr><th scope="row">${esc(r.set)}</th><td>${esc(r.display ?? r.value)}</td><td>${esc(r.target)}</td><td>${r.meets ? 'meets' : '<strong>fails</strong>'}</td></tr>`).join('');
    const offending = e.rows.flatMap((r) => r.detail ?? []);
    return `<li>${verdictChip({ verdict: e.meets ? 'checked' : 'fails', label: e.meets ? 'Checked: meets' : 'Checked: fails' })}<div>Computed by this site from ${esc(e.source)}: ${esc(e.formula)}.
              <div class="table-wrap"><table class="compact"><thead><tr><th scope="col">${esc(e.of ?? 'Set')}</th><th scope="col">Value</th><th scope="col">Target</th><th scope="col">Result</th></tr></thead><tbody>${rows}</tbody></table></div>${offending.length ? `<ul>${offending.map((o) => `<li><code>${esc(o)}</code></li>`).join('')}</ul>` : ''}</div></li>`;
  }
  if (e.kind === 'test') {
    return `<li>${verdictChip({ verdict: e.passes ? 'tested' : 'fails', label: e.passes ? 'Tested' : 'Fails' })}<div>The gates’ step “${esc(e.step)}” ${e.passes ? 'passed' : '<strong>failed</strong>'} in <a href="${esc(e.url)}" rel="noopener noreferrer">${esc(e.repository)}’s CI run</a> at the pinned commit.</div></li>`;
  }
  if (e.kind === 'refutation') return `<li>${verdictChip({ verdict: 'fails', label: 'Refuted' })}<div>${inline(e.text)} <a href="${esc(e.url)}" rel="noopener noreferrer">Source</a>, ${esc(e.date)}.</div></li>`;
  return '';
}

function goalHtml(g, library) {
  const v = g.verdict;
  const notes = [
    ...(v.qualifiers.length ? [`Assay’s table: ${v.qualifiers.map(tableText).join('; ')}`] : []),
    ...(v.assumptions.length ? [`Assumption: ${v.assumptions.map(esc).join('; ')}`] : []),
    ...(v.open.length ? [`Also cited, weaker: ${v.open.map((e) => esc(e.ref)).join(', ')}`] : []),
    ...v.warnings.map((w) => `<strong>Warning:</strong> ${esc(w)}`),
  ];
  // A failing gate is not cited by the goal; it shows as the verdict's
  // warning (rule 8).
  const shown = g.evidence.filter((e) => e.kind !== 'gate');
  const evidence = shown.length
    ? `<details class="evidence"><summary>Evidence (${shown.length})</summary><ul class="claims">${shown.map((e) => evidenceItem(e, library)).join('')}</ul></details>`
    : '<p class="provenance">No cited result, check or test bears on this goal yet.</p>';
  return `<li class="goal" id="${g.blockId}-goal-${g.id}"><p>${verdictChip(v)} ${inline(g.text)}</p>${notes.length ? `<p class="provenance">${notes.join('<br>')}</p>` : ''}${evidence}</li>`;
}

const PLURAL = { uses: 'use', instantiates: 'instantiate', 'reduces-to': 'reduce to', assumes: 'assume' };

function connectionsHtml(model, b) {
  const title = (id) => `<a href="#${id}">${inline(model.blocks.find((x) => x.id === id).title)}</a>`;
  const out = model.edges.filter((e) => e.from === b.id);
  const into = model.edges.filter((e) => e.to === b.id);
  const lines = [];
  for (const type of Object.keys(EDGE_TYPES)) {
    const os = out.filter((e) => e.type === type);
    if (os.length) lines.push(`<li>${esc(EDGE_TYPES[type].label[0].toUpperCase() + EDGE_TYPES[type].label.slice(1))} ${os.map((e) => `${title(e.to)}${e.reading ? ' (this page’s reading)' : ''}`).join(', ')}.</li>`);
  }
  for (const type of Object.keys(EDGE_TYPES)) {
    const is = into.filter((e) => e.type === type);
    if (is.length) lines.push(`<li>${is.map((e) => title(e.from)).join(', ')} ${esc(is.length > 1 ? PLURAL[type] : EDGE_TYPES[type].label)} it.</li>`);
  }
  const notes = [...out, ...into].filter((e) => e.note).map((e) => `<p class="provenance">${title(e.from)} ${esc(e.label)} ${title(e.to)}: ${inline(e.note)}</p>`);
  // An edge the source shows says where: the imports and workflow calls.
  for (const e of out.filter((x) => x.shown)) {
    const more = e.shown.length > 3 ? `, and ${e.shown.length - 3} more` : '';
    notes.push(`<p class="provenance">${title(e.from)} uses ${title(e.to)}: ${e.shown.slice(0, 3).map((w) => `<code>${esc(w)}</code>`).join('; ')}${more}.</p>`);
  }
  if (!lines.length) return '';
  return `<details class="layer"><summary>Connections</summary><ul id="${b.id}-links">${lines.join('')}</ul>${notes.join('')}</details>`;
}

function howHtml(model, b, library, concepts) {
  const concept = b.concept ? concepts.get(b.concept) : null;
  const precise = b.precise
    ? `<details class="precise" id="${b.id}-precise"><summary>Precisely</summary>${blocks(b.precise)}${b.specRef ? `<p class="provenance">Specification: ${inline(b.specRef)}</p>` : ''}</details>`
    : '';
  const body = b.plain
    ? `${b.figure ? figureHtml(b.figure, `${b.id}-figure`, b.figureCaption) : ''}${b.interactive ? interactiveHtml(b.interactive) : ''}${b.status === 'written' ? reviewLine(b.reviewed ?? model.provenance.reviewed) : ''}<div class="plain">${blocks(b.plain)}</div>${precise}`
    : '<p class="provenance">Not written yet: this block is an outline.</p>';
  return `<details class="layer" id="${b.id}-how"><summary>How it works</summary>${concept ? `<p class="builds-on">Builds on <a href="${model.root ?? '../'}concepts/${esc(concept.id)}.html">${inline(concept.title)}</a>, explained on its own page.</p>` : ''}${body}</details>`;
}

/** What a block is made of, read from the derived snapshot: its modules
    (their titles are a repository’s own words: links shown as text)
    and files at the pin, and, for the block that owns them, the gates'
    results and the template's contract. */
function madeHtml(model, b) {
  const d = model.derivedData;
  if (!d || !b.made) return '';
  const blob = (path) => githubBlob(d.repository, d.commit, path);
  const mods = b.made.modules.map((x) => `<li><a href="${esc(blob(x.path))}" rel="noopener noreferrer"><code>${esc(x.name)}</code></a>${x.declarations === 0 ? ' (import file)' : `${x.title ? `: ${inlineUnlinked(x.title)}` : ''} <span class="decl-kind">(${x.declarations} declaration${x.declarations === 1 ? '' : 's'})</span>`}</li>`).join('');
  const files = b.made.files.map((x) => `<li><a href="${esc(blob(x.path))}" rel="noopener noreferrer"><code>${esc(x.path)}</code></a>${x.summary ? `: <q>${inline(x.summary)}</q>` : ''}</li>`).join('');
  const parts = [];
  if (mods) parts.push(`<h4>Modules</h4><ul class="made">${mods}</ul>`);
  if (files) parts.push(`<h4>Files</h4><ul class="made">${files}</ul>`);
  const owned = new Set(b.made.files.map((x) => x.path));
  if (d.sources.gates && owned.has(d.sources.gates)) {
    const word = { success: 'passed', failure: '<strong>failed</strong>', skipped: 'skipped', 'not run': 'not run' };
    const rows = d.gates.ci.steps.map((st) => `<tr><th scope="row">${esc(st.name)}</th><td>${word[st.conclusion] ?? esc(st.conclusion)}</td></tr>`).join('');
    const tests = b.made.files.find((x) => x.testCommand && (x.uses ?? []).includes(d.sources.gates) && !x.path.startsWith('template/'));
    parts.push(`<h4>The gates at the pinned commit</h4><div class="table-wrap"><table class="compact"><thead><tr><th scope="col">Step of <code>${esc(d.sources.gates)}</code></th><th scope="col">In <a href="${esc(d.gates.ci.url)}" rel="noopener noreferrer">Assay’s run</a></th></tr></thead><tbody>${rows}</tbody></table></div>${tests ? `<p>In Assay, “Tests” runs ${tests.testCommand.map((c) => `<code>${esc(c)}</code>`).join(', then ')} (<code>${esc(tests.path)}</code>).</p>` : ''}`);
  }
  if (d.sources.contract && owned.has(d.sources.contract)) {
    parts.push(`<h4>The scheme contract</h4><ol class="contract">${d.contract.map((r) => `<li value="${r.n}">${inline(r.item)}</li>`).join('')}</ol><p class="provenance">Read from <a href="${esc(blob(d.sources.contract))}" rel="noopener noreferrer"><code>${esc(d.sources.contract)}</code></a>.</p>`);
  }
  return `<details class="layer" id="${b.id}-made"><summary>What it is made of</summary>${parts.join('')}<p class="provenance">Read from <a href="${esc(githubTree(d.repository, d.commit))}" rel="noopener noreferrer">${esc(d.label)} at <code>${esc(d.commit.slice(0, 7))}</code></a>.</p></details>`;
}

function blockArticle(model, b, library, concepts) {
  const lane = model.lanes.find((l) => l.id === b.lane);
  const goals = b.goals.map((g) => ({ ...g, blockId: b.id }));
  const context = (b.context ?? []).map((id) => claimItem(`assay:${id}`, library.claims[id], library.assay));
  const goalLayer = goals.length || context.length
    ? `<details class="layer" id="${b.id}-goals"><summary>Goals and evidence</summary>${goals.length ? `<ul class="goals">${goals.map((g) => goalHtml(g, library)).join('')}</ul>` : ''}${context.length ? `<h4>What Assay says about what it is</h4><ul class="claims">${context.join('')}</ul>` : ''}</details>`
    : '';
  return `<article class="map-block${b.status === 'outline' ? ' stub' : ''}" id="${b.id}" aria-labelledby="${b.id}-title">
          <p class="eyebrow">${esc(BLOCK_KINDS[b.kind])} · ${inline(lane.title)}${b.status === 'outline' ? ' · <span class="status status-planned">Outline</span>' : ''}</p>
          <h3 id="${b.id}-title" tabindex="-1">${inline(b.title)}</h3>
          <p class="purpose">${inline(b.purpose)}</p>
          <p class="verdict-line">${goals.length ? `Goals: ${esc(b.summaryText)}.` : 'No goals stated for this block.'}</p>
          ${[howHtml(model, b, library, concepts), goalLayer, madeHtml(model, b), connectionsHtml(model, b)].filter(Boolean).join('\n          ')}
          <p class="map-back"><a href="#map">Back to the map</a></p>
        </article>`;
}

/** Counts by verdict over every goal of a map, for cards and lists. */
export function mapCounts(model) {
  const goals = model.blocks.flatMap((b) => b.goals);
  const by = (v) => goals.filter((g) => g.verdict.verdict === v).length;
  return { blocks: model.blocks.length, goals: goals.length, by };
}

/** A map's page body: a scheme's page, or Assay's own (how-it-works). */
export function mapPage(map, library, concepts = new Map(), root = '../') {
  // Links inside the page are relative to where it is published.
  const model = { ...map, root };
  const spec = model.specification;
  const scheme = model.subject === 'scheme';
  const { repository, commit } = library.assay;
  const tree = `<a href="${esc(githubTree(repository, commit))}" rel="noopener noreferrer">Assay at <code>${esc(commit.slice(0, 7))}</code></a>`;
  const details = [
    model.overview ? `<details class="layer" id="overview"><summary>Overview</summary>${blocks(model.overview.text)}${model.overview.figure ? figureHtml(model.overview.figure, 'overview-figure', model.overview.figureCaption) : ''}${scheme ? `<p class="provenance">${inline(model.standardisation)}</p>` : ''}</details>` : '',
    model.parameters ? `<details class="layer" id="parameters"><summary>Parameter sets</summary>${parametersHtml(model.parameters, false)}</details>` : '',
    model.limits ? `<details class="layer" id="limits"><summary>What this page does not claim</summary><div class="callout callout-warn">${blocks(model.limits)}</div></details>` : '',
  ].join('\n        ');
  const head = scheme
    ? `<nav class="breadcrumb" aria-label="Breadcrumb"><ol><li><a href="index.html">Schemes</a></li><li aria-current="page">${esc(plain(model.title))}</li></ol></nav>
      <header class="page-head">
        <p class="eyebrow">${inline(model.family)}</p>
        <h1>${inline(model.title)}</h1>
        <p class="lede">${inline(model.summary)}</p>
        <p class="map-meta"><span class="status status-planned">${CONTENT_STATUSES[model.contentStatus]}</span> Follows <a href="${esc(spec.url)}" rel="noopener noreferrer">${esc(spec.title)}</a>, version ${esc(spec.version)}. Evidence from ${tree}.${model.scope ? ` ${inline(model.scope)}` : ''}</p>
      </header>`
    : `<header class="page-head">
        <p class="eyebrow">Assay</p>
        <h1>${inline(model.title)}</h1>
        <p class="lede">${inline(model.summary)}</p>
        <p class="map-meta">${model.scope ? `${inline(model.scope)} ` : ''}Pinned: ${tree}.</p>
      </header>`;
  const d = model.derivedData;
  const sourceRows = scheme
    ? `<dt>Specification</dt><dd><a href="${esc(spec.url)}" rel="noopener noreferrer">${esc(spec.title)}</a>, version ${esc(spec.version)}, ${esc(spec.date)}</dd>${d ? `<dt>Reference</dt><dd><a href="${esc(githubTree(d.repository, d.commit))}" rel="noopener noreferrer">${esc(d.repository)} at <code>${esc(d.commit.slice(0, 7))}</code></a>: ${d.modules.length} modules, read by <code>scripts/submissions.mjs</code> into <a href="https://github.com/swva-technologies/assay-web/blob/main/content/derived/${esc(model.derived)}.json" rel="noopener noreferrer"><code>content/derived/${esc(model.derived)}.json</code></a></dd>` : ''}`
    : `<dt>Source</dt><dd>${tree}${d ? `: ${d.modules.length} modules and ${d.files.length} other files, read by <code>scripts/ingest.mjs</code> into <a href="https://github.com/swva-technologies/assay-web/blob/main/content/derived/${esc(model.derived)}.json" rel="noopener noreferrer"><code>content/derived/${esc(model.derived)}.json</code></a>; the gates as they ended in <a href="${esc(d.gates.ci.url)}" rel="noopener noreferrer">Assay’s CI run</a> at that commit` : ''}</dd>`;
  return `    <div class="container">
      ${head}
      <section class="map-section" id="map" aria-labelledby="map-heading" data-map>
        <h2 id="map-heading" class="visually-hidden">The map</h2>
        <p class="map-hint" id="map-hint">Select a block to see what it is for, how it works and what supports it. On a keyboard, Tab reaches the map, the arrow keys move between blocks, Enter opens one and Escape returns to the map.</p>
        <div class="map-scroll">
          ${mapSvg(model, 'large')}
          ${mapSvg(model, 'wide')}
          ${mapSvg(model, 'narrow')}
        </div>
        ${legendHtml(model)}
        ${outlineHtml(model)}
      </section>
      <section class="map-panel" id="blocks" aria-labelledby="blocks-heading">
        <h2 id="blocks-heading">${scheme ? 'Building blocks' : 'Parts of Assay'}</h2>
        ${model.blocks.map((b) => blockArticle(model, b, library, concepts)).join('\n        ')}
      </section>
      <section class="map-more" aria-label="More about ${esc(plain(model.title))}">
        ${details}
      </section>
      ${model.errata?.length ? errataHtml(model) : ''}
      <section aria-labelledby="provenance" class="provenance">
        <h2 id="provenance">Where this page comes from</h2>
        <dl>
          ${sourceRows}
          <dt>Written by</dt><dd>${esc(model.provenance.author)}</dd>
          <dt>Reviewed</dt><dd>${model.provenance.reviewed ? `The whole page: ${esc(model.provenance.reviewed.by)}, ${esc(model.provenance.reviewed.date)}, as of ${commitLink(model.provenance.reviewed.commit)}` : `${model.blocks.filter((b) => b.reviewed).length} of ${model.blocks.filter((b) => b.status === 'written').length} written blocks`}</dd>
          <dt>Map</dt><dd><a href="https://github.com/swva-technologies/assay-web/blob/main/content/maps/${esc(model.id)}.json" rel="noopener noreferrer"><code>content/maps/${esc(model.id)}.json</code></a></dd>
        </dl>
      </section>
    </div>`;
}
