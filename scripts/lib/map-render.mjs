/* A map's page (plan §1.0, §1.1, §6): the starting state is the scheme's
   name, one line, and the map; every block is one step away, and every
   layer of a block one step further. Static HTML and SVG, complete without
   JavaScript; js/map.js adds focus on top of it. */

import { escapeHtml as esc, inline, blocks } from './markup.mjs';
import { CONTENT_STATUSES } from './schema.mjs';
import { BLOCK_KINDS, EDGE_TYPES } from './map.mjs';
import { layoutMap, LAYOUTS } from './map-layout.mjs';
import { claimItem, figureHtml, interactiveHtml, reviewLine, parametersHtml, errataHtml, commitLink, githubTree } from './render.mjs';

const plain = (t) => inline(t).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const verdictChip = (v) => `<span class="vchip vchip-${v.verdict}">${esc(v.label)}</span>`;
const tableText = (t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>');

/** One layout of the map as SVG. Boxes are links to their block, so the
    map works as a table of contents without script. */
export function mapSvg(model, name) {
  const L = layoutMap(model, name);
  const arrow = `${name}-arrow`;
  const lanes = L.lanes.map((l) => `<g class="map-lane"><rect x="2" y="${l.y}" width="${L.width - 4}" height="${l.height}" rx="10"/><text class="map-lane-title" x="${LAYOUTS[name].pad + 4}" y="${l.y + 17}">${esc(plain(l.title))}</text></g>`).join('');
  const edges = L.edges.map((e) => `<path class="map-edge map-edge-${e.type}${e.reading ? ' map-edge-reading' : ''}" data-from="${e.from}" data-to="${e.to}" d="${e.d}" marker-end="url(#${arrow})"/>`).join('');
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
    return `<a class="map-node" href="#${b.id}" data-block="${b.id}" data-row="${box.row}" data-x="${x}" aria-label="${esc(label)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/><text class="map-title">${title}</text>${kind}${summary}</a>`;
  }).join('');
  return `<svg class="map-svg map-${name}" viewBox="0 0 ${L.width} ${L.height}" width="${L.width}" height="${L.height}" role="group" aria-label="${esc(`Map of ${plain(model.title)}: its building blocks, lane by lane`)}"><defs><marker id="${arrow}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path class="map-arrow" d="M0 0 10 5 0 10z"/></marker></defs>${lanes}${edges}${boxes}</svg>`;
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
  return `<ul class="map-legend">${items.join('')}<li>Each box: the block, its kind, and what its goals’ evidence establishes.</li></ul>`;
}

/** One evidence item of a goal. */
function evidenceItem(e, library) {
  if (e.kind === 'theorem') return claimItem(`assay:${e.ref}`, library.claims[e.ref], library.assay);
  if (e.kind === 'check') {
    const rows = e.rows.map((r) => `<tr><th scope="row">${esc(r.set)}</th><td>2^${esc(r.value)}</td><td>${esc(r.target)}</td><td>${r.meets ? 'meets' : '<strong>fails</strong>'}</td></tr>`).join('');
    return `<li>${verdictChip({ verdict: e.meets ? 'checked' : 'fails', label: e.meets ? 'Checked: meets' : 'Checked: fails' })}<div>Computed by this site from the parameter table: ${esc(e.formula)}.
              <div class="table-wrap"><table class="compact"><thead><tr><th scope="col">Set</th><th scope="col">Value</th><th scope="col">Target</th><th scope="col">Result</th></tr></thead><tbody>${rows}</tbody></table></div></div></li>`;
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
  const evidence = g.evidence.length
    ? `<details class="evidence"><summary>Evidence (${g.evidence.length})</summary><ul class="claims">${g.evidence.map((e) => evidenceItem(e, library)).join('')}</ul></details>`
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
  if (!lines.length) return '';
  return `<details class="layer"><summary>Connections</summary><ul>${lines.join('')}</ul>${notes.join('')}</details>`;
}

function howHtml(model, b, library, concepts) {
  const concept = b.concept ? concepts.get(b.concept) : null;
  const precise = b.precise
    ? `<details class="precise" id="${b.id}-precise"><summary>Precisely</summary>${blocks(b.precise)}${b.specRef ? `<p class="provenance">Specification: ${inline(b.specRef)}</p>` : ''}</details>`
    : '';
  const body = b.plain
    ? `${b.figure ? figureHtml(b.figure, `${b.id}-figure`, b.figureCaption) : ''}${b.interactive ? interactiveHtml(b.interactive) : ''}${b.status === 'written' ? reviewLine(b.reviewed ?? model.provenance.reviewed) : ''}<div class="plain">${blocks(b.plain)}</div>${precise}`
    : '<p class="provenance">Not written yet: this block is an outline.</p>';
  return `<details class="layer" id="${b.id}-how"><summary>How it works</summary>${concept ? `<p class="builds-on">Builds on <a href="../concepts/${esc(concept.id)}.html">${inline(concept.title)}</a>, explained on its own page.</p>` : ''}${body}</details>`;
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
          ${howHtml(model, b, library, concepts)}
          ${goalLayer}
          ${connectionsHtml(model, b)}
          <p class="map-back"><a href="#map">Back to the map</a></p>
        </article>`;
}

/** Counts by verdict over every goal of a map, for cards and lists. */
export function mapCounts(model) {
  const goals = model.blocks.flatMap((b) => b.goals);
  const by = (v) => goals.filter((g) => g.verdict.verdict === v).length;
  return { blocks: model.blocks.length, goals: goals.length, by };
}

/** A scheme map's page body. */
export function mapPage(model, library, concepts = new Map()) {
  const spec = model.specification;
  const { repository, commit } = library.assay;
  const details = [
    model.overview ? `<details class="layer" id="overview"><summary>Overview</summary>${blocks(model.overview.text)}${model.overview.figure ? figureHtml(model.overview.figure, 'overview-figure', model.overview.figureCaption) : ''}<p class="provenance">${inline(model.standardisation)}</p></details>` : '',
    model.parameters ? `<details class="layer" id="parameters"><summary>Parameter sets</summary>${parametersHtml(model.parameters, false)}</details>` : '',
    model.limits ? `<details class="layer" id="limits"><summary>What this page does not claim</summary><div class="callout callout-warn">${blocks(model.limits)}</div></details>` : '',
  ].join('\n        ');
  return `    <div class="container">
      <nav class="breadcrumb" aria-label="Breadcrumb"><ol><li><a href="index.html">Schemes</a></li><li aria-current="page">${esc(plain(model.title))}</li></ol></nav>
      <header class="page-head">
        <p class="eyebrow">${inline(model.family)}</p>
        <h1>${inline(model.title)}</h1>
        <p class="lede">${inline(model.summary)}</p>
        <p class="map-meta"><span class="status status-planned">${CONTENT_STATUSES[model.contentStatus]}</span> Follows <a href="${esc(spec.url)}" rel="noopener noreferrer">${esc(spec.title)}</a>, version ${esc(spec.version)}. Evidence from <a href="${esc(githubTree(repository, commit))}" rel="noopener noreferrer">Assay at <code>${esc(commit.slice(0, 7))}</code></a>.${model.scope ? ` ${inline(model.scope)}` : ''}</p>
      </header>
      <section class="map-section" id="map" aria-labelledby="map-heading" data-map>
        <h2 id="map-heading" class="visually-hidden">The map</h2>
        <p class="map-hint">Select a block to see what it is for, how it works and what supports it.</p>
        <div class="map-scroll">
          ${mapSvg(model, 'large')}
          ${mapSvg(model, 'wide')}
          ${mapSvg(model, 'narrow')}
        </div>
        ${legendHtml(model)}
        ${outlineHtml(model)}
      </section>
      <section class="map-panel" id="blocks" aria-labelledby="blocks-heading">
        <h2 id="blocks-heading">Building blocks</h2>
        ${model.blocks.map((b) => blockArticle(model, b, library, concepts)).join('\n        ')}
      </section>
      <section class="map-more" aria-label="More about ${esc(plain(model.title))}">
        ${details}
      </section>
      ${model.errata?.length ? errataHtml(model) : ''}
      <section aria-labelledby="provenance" class="provenance">
        <h2 id="provenance">Where this page comes from</h2>
        <dl>
          <dt>Specification</dt><dd><a href="${esc(spec.url)}" rel="noopener noreferrer">${esc(spec.title)}</a>, version ${esc(spec.version)}, ${esc(spec.date)}</dd>
          <dt>Written by</dt><dd>${esc(model.provenance.author)}</dd>
          <dt>Reviewed</dt><dd>${model.provenance.reviewed ? `The whole page: ${esc(model.provenance.reviewed.by)}, ${esc(model.provenance.reviewed.date)}, as of ${commitLink(model.provenance.reviewed.commit)}` : `${model.blocks.filter((b) => b.reviewed).length} of ${model.blocks.filter((b) => b.status === 'written').length} written blocks`}</dd>
          <dt>Map</dt><dd><a href="https://github.com/swva-technologies/assay-web/blob/main/content/maps/${esc(model.id)}.json" rel="noopener noreferrer"><code>content/maps/${esc(model.id)}.json</code></a></dd>
        </dl>
      </section>
    </div>`;
}
