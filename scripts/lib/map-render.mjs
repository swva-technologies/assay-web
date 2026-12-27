/* A map's page (plan §1.0, §1.1, §6, §12): a scheme, or Assay itself.
   The page is picture-led and starts small. From the top: the scheme's name
   and one line; its story in pictures, act by act (when the map tells one);
   what a key and a signature are made of, to scale; every building block as
   a card that opens onto its figure, its plain and precise text and what
   Assay proves or checks about it; then how the blocks fit together, a map
   whose lines show for the block in focus. Static HTML and SVG, complete
   without JavaScript; js/map.js and js/app.js add focus and the tabs. */

import { escapeHtml as esc, inline, inlineUnlinked, blocks, plainText as plain } from './markup.mjs';
import { CONTENT_STATUSES } from './schema.mjs';
import { BLOCK_KINDS, EDGE_TYPES } from './map.mjs';
import { SUMMARY_WORDS } from './verdict.mjs';
import { layoutMap, LAYOUTS } from './map-layout.mjs';
import { legendHtml as figureLegend } from './figure.mjs';
import { grouped, anatomyFigure } from '../../js/lib/tape.js';
import { claimItem, figureHtml, interactiveHtml, reviewLine, parametersHtml, errataHtml, commitLink, githubTree, githubBlob, iconHtml, readingLevelHtml } from './render.mjs';

/** "a, b and c". */
const listOf = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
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
  if (!types.length) return '';
  const sample = (cls) => `<svg class="map-legend-line" viewBox="0 0 36 10" width="36" height="10" aria-hidden="true"><path class="map-edge ${cls}" d="M2 5 H34"/></svg>`;
  const items = types.map((t) => `<li>${sample(`map-edge-${t}`)} ${esc(EDGE_TYPES[t].label)}</li>`);
  if (model.edges.some((e) => e.reading)) items.push(`<li>${sample('map-edge-reading')} this page’s reading, not a cited theorem</li>`);
  return `<ul class="map-legend">${items.join('')}<li>A line starts at a block and its arrow points at the block it connects to; it has the colour of the stripe on the block it starts from.</li></ul>`;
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

/** A block's connections as sentences: [html]. */
function connectionLines(model, b) {
  const title = (id) => `<a href="#${id}">${inline(model.blocks.find((x) => x.id === id).title)}</a>`;
  const out = model.edges.filter((e) => e.from === b.id);
  const into = model.edges.filter((e) => e.to === b.id);
  const lines = [];
  for (const type of Object.keys(EDGE_TYPES)) {
    const os = out.filter((e) => e.type === type);
    if (os.length) lines.push(`${esc(EDGE_TYPES[type].label[0].toUpperCase() + EDGE_TYPES[type].label.slice(1))} ${os.map((e) => `${title(e.to)}${e.reading ? ' (this page’s reading)' : ''}`).join(', ')}.`);
  }
  for (const type of Object.keys(EDGE_TYPES)) {
    const is = into.filter((e) => e.type === type);
    if (is.length) lines.push(`${is.map((e) => title(e.from)).join(', ')} ${esc(is.length > 1 ? PLURAL[type] : EDGE_TYPES[type].label)} it.`);
  }
  return lines;
}

function connectionsHtml(model, b) {
  const title = (id) => `<a href="#${id}">${inline(model.blocks.find((x) => x.id === id).title)}</a>`;
  const out = model.edges.filter((e) => e.from === b.id);
  const into = model.edges.filter((e) => e.to === b.id);
  const lines = connectionLines(model, b);
  if (!lines.length) return '';
  const notes = [...out, ...into].filter((e) => e.note).map((e) => `<p class="provenance">${title(e.from)} ${esc(e.label)} ${title(e.to)}: ${inline(e.note)}</p>`);
  // An edge the source shows says where: the imports and workflow calls.
  for (const e of out.filter((x) => x.shown)) {
    const more = e.shown.length > 3 ? `, and ${e.shown.length - 3} more` : '';
    notes.push(`<p class="provenance">${title(e.from)} uses ${title(e.to)}: ${e.shown.slice(0, 3).map((w) => `<code>${esc(w)}</code>`).join('; ')}${more}.</p>`);
  }
  return `<div class="block-part connections"><h5>How it connects</h5><ul id="${b.id}-links">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>${notes.join('')}<p class="provenance"><a href="#map" data-on-map="${b.id}">See it among the other blocks</a></p></div>`;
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
  if (mods) parts.push(`<h5>Modules</h5><ul class="made">${mods}</ul>`);
  if (files) parts.push(`<h5>Files</h5><ul class="made">${files}</ul>`);
  const owned = new Set(b.made.files.map((x) => x.path));
  if (d.sources.gates && owned.has(d.sources.gates)) {
    const word = { success: 'passed', failure: '<strong>failed</strong>', skipped: 'skipped', 'not run': 'not run' };
    const rows = d.gates.ci.steps.map((st) => `<tr><th scope="row">${esc(st.name)}</th><td>${word[st.conclusion] ?? esc(st.conclusion)}</td></tr>`).join('');
    const tests = b.made.files.find((x) => x.testCommand && (x.uses ?? []).includes(d.sources.gates) && !x.path.startsWith('template/'));
    parts.push(`<h5>The gates at the pinned commit</h5><div class="table-wrap"><table class="compact"><thead><tr><th scope="col">Step of <code>${esc(d.sources.gates)}</code></th><th scope="col">In <a href="${esc(d.gates.ci.url)}" rel="noopener noreferrer">Assay’s run</a></th></tr></thead><tbody>${rows}</tbody></table></div>${tests ? `<p>In Assay, “Tests” runs ${tests.testCommand.map((c) => `<code>${esc(c)}</code>`).join(', then ')} (<code>${esc(tests.path)}</code>).</p>` : ''}`);
  }
  if (d.sources.contract && owned.has(d.sources.contract)) {
    parts.push(`<h5>The scheme contract</h5><ol class="contract">${d.contract.map((r) => `<li value="${r.n}">${inline(r.item)}</li>`).join('')}</ol><p class="provenance">Read from <a href="${esc(blob(d.sources.contract))}" rel="noopener noreferrer"><code>${esc(d.sources.contract)}</code></a>.</p>`);
  }
  return `<details class="layer" id="${b.id}-made"><summary>What it is made of</summary>${parts.join('')}<p class="provenance">Read from <a href="${esc(githubTree(d.repository, d.commit))}" rel="noopener noreferrer">${esc(d.label)} at <code>${esc(d.commit.slice(0, 7))}</code></a>.</p></details>`;
}

/** A block's verdicts as chips, one per verdict its goals reach: the
    counts the verdict engine gives, in its words. */
function summaryChips(b) {
  if (!b.summary.length) return '<span class="vchip vchip-none">no goals stated</span>';
  return b.summary.map((x) => `<span class="vchip vchip-${x.verdict}">${x.count} ${esc(SUMMARY_WORDS[x.verdict])}</span>`).join(' ');
}

/** A block's picture and words: its figure (when it has one), the plain
    layer, the precise layer one tap away. */
function howHtml(model, b, concepts) {
  const concept = b.concept ? concepts.get(b.concept) : null;
  const builds = concept ? `<p class="builds-on">Builds on <a href="${model.root ?? '../'}concepts/${esc(concept.id)}.html">${inline(concept.title)}</a>, explained on its own page.</p>` : '';
  if (!b.plain) return `${builds}<p class="provenance">Not written yet: this block is an outline.</p>`;
  const precise = b.precise
    ? `<details class="precise" id="${b.id}-precise"><summary>Precisely</summary>${blocks(b.precise)}${b.specRef ? `<p class="provenance">Specification: ${inline(b.specRef)}</p>` : ''}</details>`
    : '';
  const picture = `${b.figure ? figureHtml(b.figure, `${b.id}-figure`, b.figureCaption) : ''}${b.interactive ? interactiveHtml(b.interactive) : ''}`;
  const text = `<div class="block-text">${builds}<div class="plain">${blocks(b.plain)}</div>${precise}${b.status === 'written' ? reviewLine(b.reviewed ?? model.provenance.reviewed) : ''}</div>`;
  return picture ? `<div class="block-how"><div class="block-picture">${picture}</div>${text}</div>` : text;
}

/** One block as a card: what it is (kind, title, one sentence, what its
    goals' evidence establishes), then one fold with everything else, in
    reading order: picture, plain, precise, what Assay proves or checks,
    what it is made of, how it connects. */
function blockArticle(model, b, library, concepts) {
  const goals = b.goals.map((g) => ({ ...g, blockId: b.id }));
  const context = (b.context ?? []).map((id) => claimItem(`assay:${id}`, library.claims[id], library.assay));
  const assay = `<div class="block-part in-assay" id="${b.id}-goals"><h5>What Assay proves or checks about it</h5>${goals.length ? `<ul class="goals">${goals.map((g) => goalHtml(g, library)).join('')}</ul>` : '<p class="provenance">No goals stated for this block.</p>'}${context.length ? `<h5>What Assay says about what it is</h5><ul class="claims">${context.join('')}</ul>` : ''}</div>`;
  return `<article class="map-block${b.status === 'outline' ? ' stub' : ''}" id="${b.id}" aria-labelledby="${b.id}-title">
          <div class="block-head">${b.icon ? `<span class="block-icon">${iconHtml(b.icon)}</span>` : ''}<p class="eyebrow">${esc(BLOCK_KINDS[b.kind])}${b.status === 'outline' ? ' · <span class="status status-planned">Outline</span>' : ''}</p>
          <h4 class="block-title" id="${b.id}-title" tabindex="-1">${inline(b.title)}</h4></div>
          <p class="purpose">${inline(b.purpose)}</p>
          <p class="verdict-line"><span class="visually-hidden">Goals: </span>${summaryChips(b)}</p>
          <details class="layer block-fold" id="${b.id}-how"><summary>How it works</summary>
          ${[howHtml(model, b, concepts), assay, madeHtml(model, b), connectionsHtml(model, b)].filter(Boolean).join('\n          ')}
          </details>
        </article>`;
}

/** Counts by verdict over every goal of a map, for cards and lists. */
export function mapCounts(model) {
  const goals = model.blocks.flatMap((b) => b.goals);
  const by = (v) => goals.filter((g) => g.verdict.verdict === v).length;
  return { blocks: model.blocks.length, goals: goals.length, by };
}

/** The story: the scheme in pictures. Each act is a few steps, each step a
    figure with a few words; with script one act shows at a time, behind
    tabs, and without it they follow one another. */
function storyHtml(model) {
  const s = model.story;
  const title = (id) => inline(model.blocks.find((b) => b.id === id).title);
  // A scheme has building blocks; Assay has parts.
  const noun = model.subject === 'scheme' ? 'block' : 'part';
  const tabs = s.acts.map((act, i) => `<button type="button" class="tab" data-tab="story-${act.id}" aria-pressed="${i === 0}"><span class="tab-n">${i + 1}</span> ${inline(act.title)}</button>`).join('');
  const acts = s.acts.map((act, i) => {
    const next = s.acts[i + 1];
    const steps = act.steps.map((step, j) => {
      const id = `story-${act.id}-${j + 1}`;
      return `<li class="story-step" id="${id}">
              <div class="step-picture">${figureHtml(step.figure, `${id}-figure`, undefined, { legend: false })}</div>
              <div class="step-text">
                <h4><span class="step-n">${j + 1}</span> ${inline(step.title)}</h4>
                <p>${inline(step.text)}</p>
                ${step.analogy ? `<p class="analogy"><strong>Analogy.</strong> ${inline(step.analogy)}</p>` : ''}
                ${step.exact ? `<details class="precise"><summary>Exactly</summary>${blocks(step.exact)}</details>` : ''}
                ${step.blocks ? `<p class="step-blocks">The ${noun}s that do this: ${step.blocks.map((b) => `<a href="#${b}">${title(b)}</a>`).join(', ')}.</p>` : ''}
              </div>
            </li>`;
    }).join('\n            ');
    return `<section class="story-act${i === 0 ? ' is-current' : ''}" id="story-${act.id}" aria-labelledby="story-${act.id}-title" data-pane>
          <h3 id="story-${act.id}-title" tabindex="-1"><span class="act-n">${i + 1}</span> ${inline(act.title)}</h3>
          <p class="act-summary">${inline(act.summary)}</p>
          <ol class="story-steps">
            ${steps}
          </ol>
          <p class="story-next">${next ? `<a class="btn btn-primary" href="#story-${next.id}">Next: ${inline(next.title)}</a>` : `<a class="btn btn-primary" href="#${model.anatomy ? 'anatomy' : 'blocks'}">Next: ${model.anatomy ? 'what it is made of' : model.subject === 'scheme' ? 'the building blocks' : 'the parts of Assay'}</a>`}</p>
        </section>`;
  }).join('\n        ');
  // One legend for the whole story: the colours mean the same in every step.
  const key = figureLegend(s.acts.flatMap((act) => act.steps.map((st) => st.figure)), 'Colours in these pictures');
  const storyLegend = key ? `<div class="story-key"><span class="story-key-label">In every picture</span>${key}</div>` : '';
  return `<section class="story" id="story" aria-labelledby="story-heading" data-tabs>
        <h2 id="story-heading">${s.title ? inline(s.title) : `${inline(model.title)} in pictures`}</h2>
        <p class="story-intro">${inline(s.intro)}</p>
        ${storyLegend}
        <div class="tabs" role="group" aria-label="The acts of the story">${tabs}</div>
        ${acts}
      </section>`;
}

/** What the page carries of an anatomy, so that script can draw any
    parameter set: the strings' and parts' names and roles once, and each
    set's lengths (js/lib/tape.js `anatomyFigure` reads it, here and on the
    page). */
export function anatomyData(model) {
  const a = model.anatomy;
  return {
    name: plain(model.title),
    unit: a.unit,
    perRow: a.perRow,
    strings: a.sets[0].strings.map((x) => ({ label: plain(x.label), parts: x.parts.map((p) => [plain(p.label), p.role ?? '']) })),
    sets: a.sets.map((set) => [set.set, set.strings.map((x) => x.parts.map((p) => p.length))]),
  };
}

/** The anatomy: each string of the map (a key, a signature) drawn to one
    scale for one parameter set, and a list of what each part is. The page
    holds the first set's drawing and every set's lengths; with script a
    chooser draws any other set from them (js/anatomy.js), and without it
    the table under the drawing gives every size. The sizes come from the
    strings' size checks (map.mjs). */
function anatomyHtml(model) {
  const a = model.anatomy;
  const data = anatomyData(model);
  const first = anatomyFigure(data, 0);
  const options = a.sets.map((set) => `<option>${esc(set.set)}</option>`).join('');
  const parts = a.strings.map((str) => `<div class="anatomy-string"><h3>${inline(str.label)}</h3><ol class="anatomy-parts">${str.parts.map((p) => `<li><strong>${inline(p.label)}</strong>${p.text ? `: ${inline(p.text)}` : ''}${p.block ? ` <a class="more-link" href="#${p.block}">${inline(model.blocks.find((b) => b.id === p.block).title)}</a>` : ''}</li>`).join('')}</ol></div>`).join('');
  const table = a.strings.map((str, k) => {
    const head = str.parts.map((p, j) => `<th scope="col">${j + 1} ${inline(p.label)}</th>`).join('');
    const rows = a.sets.map((set) => `<tr><th scope="row">${esc(set.set)}</th>${set.strings[k].parts.map((p) => `<td>${grouped(p.length)}</td>`).join('')}<td>${grouped(set.strings[k].total)}</td></tr>`).join('');
    return `<h3>${inline(str.label)}, in ${a.unit}s</h3><div class="table-wrap"><table class="compact"><thead><tr><th scope="col">Parameter set</th>${head}<th scope="col">Total</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }).join('');
  return `<section class="anatomy" id="anatomy" aria-labelledby="anatomy-heading">
        <h2 id="anatomy-heading">${a.strings.length > 1 ? `What ${listOf(a.strings.map((x) => `a ${esc(plain(x.label).toLowerCase())}`))} are made of` : `What a ${esc(plain(a.strings[0].label).toLowerCase())} is made of`}</h2>
        ${a.intro ? `<p>${inline(a.intro)}</p>` : ''}
        <p class="pick"><label for="anatomy-set">Parameter set</label> <select id="anatomy-set" data-anatomy-for="anatomy-cases">${options}</select></p>
        <div class="anatomy-body">
          <div class="anatomy-cases" id="anatomy-cases" data-case="${esc(first.set)}" data-anatomy="${esc(JSON.stringify(data))}">
          ${figureHtml(first.spec, 'anatomy-figure', first.caption)}
          </div>
          <div class="anatomy-key">${parts}</div>
        </div>
        <details class="layer"><summary>Every part’s size, for every parameter set</summary>${table}<p class="provenance">Computed by this site from the parameter table, with the formulas of the size checks; the building blocks cite the checks.</p></details>
      </section>`;
}

/** The blocks, lane by lane, each a card. */
function blocksHtml(model, library, concepts) {
  return model.lanes.map((lane) => {
    const bs = model.blocks.map((b, i) => [b, i]).filter(([b]) => b.lane === lane.id)
      .sort(([a, i], [b, j]) => (a.order ?? 1e6) - (b.order ?? 1e6) || i - j).map(([b]) => b);
    if (!bs.length) return '';
    return `<section class="lane" aria-labelledby="lane-${lane.id}">
          <h3 class="lane-title" id="lane-${lane.id}">${inline(lane.title)}</h3>
          <div class="cards">
        ${bs.map((b) => blockArticle(model, b, library, concepts)).join('\n        ')}
          </div>
        </section>`;
  }).join('\n        ');
}

/** What the map says of the block in focus, under the map: its name, its
    sentence, its goals' verdicts, its connections, and the way to its card. */
function mapInfoHtml(model) {
  const items = model.blocks.map((b) => {
    const lines = connectionLines(model, b);
    return `<div class="map-info-item" id="map-info-${b.id}" data-for="${b.id}" hidden><p class="map-info-title"><strong>${inline(b.title)}</strong> <span class="eyebrow">${esc(BLOCK_KINDS[b.kind])}</span></p><p>${inline(b.purpose)}</p><p class="verdict-line">${summaryChips(b)}</p>${lines.length ? `<ul>${lines.map((l) => `<li>${l}</li>`).join('')}</ul>` : '<p class="provenance">No line joins it to another block.</p>'}<p><a class="btn" href="#${b.id}">Open this block</a></p></div>`;
  }).join('');
  return `<div class="map-info" id="map-info" aria-live="polite">${items}</div>`;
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
    model.overview ? `<details class="layer" id="overview"><summary>Overview, for specialists</summary>${blocks(model.overview.text)}${model.overview.figure ? figureHtml(model.overview.figure, 'overview-figure', model.overview.figureCaption) : ''}${scheme ? `<p class="provenance">${inline(model.standardisation)}</p>` : ''}</details>` : '',
    model.parameters ? `<details class="layer" id="parameters"><summary>Parameter sets</summary>${parametersHtml(model.parameters, false)}</details>` : '',
    model.limits ? `<details class="layer" id="limits"><summary>What this page does not claim</summary><div class="callout callout-warn">${blocks(model.limits)}</div></details>` : '',
  ].filter(Boolean).join('\n        ');
  const precise = model.blocks.some((b) => b.precise) || (model.story?.acts ?? []).some((act) => act.steps.some((st) => st.exact));
  const jump = [
    model.story ? ['story', 'In pictures'] : null,
    model.anatomy ? ['anatomy', 'Sizes'] : null,
    ['blocks', scheme ? `Building blocks (${model.blocks.length})` : `Parts (${model.blocks.length})`],
    ['map', 'How they fit'],
    details ? ['more', 'More'] : null,
  ].filter(Boolean);
  const jumpHtml = `<nav class="page-jump" id="page-jump" aria-label="On this page"><ul>${jump.map(([id, label]) => `<li><a href="#${id}">${label}</a></li>`).join('')}</ul></nav>`;
  const head = scheme
    ? `<nav class="breadcrumb" aria-label="Breadcrumb"><ol><li><a href="index.html">Schemes</a></li><li aria-current="page">${esc(plain(model.title))}</li></ol></nav>
      <header class="page-head">
        <p class="eyebrow">${inline(model.family)}</p>
        <h1>${inline(model.title)}</h1>
        <p class="lede">${inline(model.summary)}</p>
        <p class="map-meta"><span class="status status-planned">${CONTENT_STATUSES[model.contentStatus]}</span> Follows <a href="${esc(spec.url)}" rel="noopener noreferrer">${esc(spec.title)}</a>, version ${esc(spec.version)}. Evidence from ${tree}.${model.scope ? ` ${inline(model.scope)}` : ''}</p>
        ${precise ? readingLevelHtml() : ''}
      </header>`
    : `<header class="page-head">
        <p class="eyebrow">Assay</p>
        <h1>${inline(model.title)}</h1>
        <p class="lede">${inline(model.summary)}</p>
        <p class="map-meta">${model.scope ? `${inline(model.scope)} ` : ''}Pinned: ${tree}.</p>
        ${precise ? readingLevelHtml() : ''}
      </header>`;
  const d = model.derivedData;
  const sourceRows = scheme
    ? `<dt>Specification</dt><dd><a href="${esc(spec.url)}" rel="noopener noreferrer">${esc(spec.title)}</a>, version ${esc(spec.version)}, ${esc(spec.date)}</dd>${d ? `<dt>Reference</dt><dd><a href="${esc(githubTree(d.repository, d.commit))}" rel="noopener noreferrer">${esc(d.repository)} at <code>${esc(d.commit.slice(0, 7))}</code></a>: ${d.modules.length} modules, read by <code>scripts/submissions.mjs</code> into <a href="https://github.com/swva-technologies/assay-web/blob/main/content/derived/${esc(model.derived)}.json" rel="noopener noreferrer"><code>content/derived/${esc(model.derived)}.json</code></a></dd>` : ''}`
    : `<dt>Source</dt><dd>${tree}${d ? `: ${d.modules.length} modules and ${d.files.length} other files, read by <code>scripts/ingest.mjs</code> into <a href="https://github.com/swva-technologies/assay-web/blob/main/content/derived/${esc(model.derived)}.json" rel="noopener noreferrer"><code>content/derived/${esc(model.derived)}.json</code></a>; the gates as they ended in <a href="${esc(d.gates.ci.url)}" rel="noopener noreferrer">Assay’s CI run</a> at that commit` : ''}</dd>`;
  const hasEdges = model.edges.length > 0;
  return `    <div class="container">
      ${head}
      ${jumpHtml}
      ${model.story ? storyHtml(model) : ''}
      ${model.anatomy ? anatomyHtml(model) : ''}
      <section class="blocks" id="blocks" aria-labelledby="blocks-heading">
        <h2 id="blocks-heading">${scheme ? 'Building blocks' : 'Parts of Assay'}</h2>
        <p class="section-lede">Each ${scheme ? 'block' : 'part'} says what it is for in one sentence, and what its goals’ evidence establishes. Open one for ${scheme ? 'its picture, ' : ''}how it works in plain words and precisely, and what Assay proves or checks about it.</p>
        ${blocksHtml(model, library, concepts)}
      </section>
      <section class="map-section" id="map" aria-labelledby="map-heading" data-map>
        <h2 id="map-heading">How the ${scheme ? 'blocks' : 'parts'} fit together</h2>
        <p class="map-hint" id="map-hint">${hasEdges ? `Select a ${scheme ? 'block' : 'part'} to see its lines: what it uses, and what uses it. ` : ''}On a keyboard, Tab reaches the map, the arrow keys move between ${scheme ? 'blocks' : 'parts'}, Enter selects one and Escape clears the selection.</p>
        <div class="map-scroll">
          ${mapSvg(model, 'large')}
          ${mapSvg(model, 'wide')}
          ${mapSvg(model, 'narrow')}
        </div>
        ${mapInfoHtml(model)}
        ${legendHtml(model)}
        ${outlineHtml(model)}
      </section>
      ${details ? `<section class="map-more" id="more" aria-label="More about ${esc(plain(model.title))}">
        <h2>More</h2>
        ${details}
      </section>` : ''}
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
