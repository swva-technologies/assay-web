/* The map format, assay-web/map@1 (docs/MAP_FORMAT.md): a scheme, or Assay
   itself, as a graph of building blocks, each with the goals it is meant to
   reach. The overlay is written by people; the evidence it cites is read from
   content/assay.json (grounded claims at a pinned commit) and computed by the
   recomputed checks. joinMap() puts the two together and refuses every
   contradiction between them, so a person can never state more than the
   evidence supports. The verdicts come from scripts/lib/verdict.mjs.

   Maps are untrusted input like manifests: text goes through the inline
   markup, figures through the declarative renderer, interactive figures and
   checks are named from this app's own registries. */

import { inline, checkHref } from './markup.mjs';
import { checkFigure, ROLES } from './figure.mjs';
import { ID, DATE, PUBLISHED, REPO, COMMIT, isText, checkText, checkSearch, checkReview, checkClaim, BLOCK_STATUSES, INTERACTIVE, CONTENT_STATUSES } from './schema.mjs';
import { ICONS } from './figures/icons.mjs';
import { CHECKS, runCheck, checkParts } from './checks.mjs';
import { goalVerdict, blockSummary, summaryText, CONTEXT_STATUSES } from './verdict.mjs';
import { checkPattern, ownership, derivedEdges, layerEvidence, gateEvidence, failingGates, joinable } from './map-derived.mjs';

export const MAP_SCHEMA_ID = 'assay-web/map@1';
/* Ids the page around a map uses itself (the shell, the map's sections and
   panels, the layouts' markers). A block's id, and the ids made from it
   (<id>-how, <id>-goals, …), must not meet them. */
export const RESERVED_IDS = ['main', 'theme-toggle', 'reading-level', 'page-jump', 'map', 'map-heading', 'map-hint', 'map-info', 'blocks', 'blocks-heading', 'story', 'story-heading', 'anatomy', 'anatomy-heading', 'anatomy-set', 'more', 'overview', 'overview-figure', 'parameters', 'limits', 'corrections', 'provenance', 'large', 'wide', 'narrow'];
/* Namespaces the page makes ids in: each layout's arrow markers
   (large-arrow-c0, …), the overview figure's title and description, the
   story's acts and steps (story-<act>-<n>), the anatomy's drawing
   (anatomy-figure), the lanes' headings (lane-<id>) and the map's own parts
   (map-info-<block>). A block id may not lie in one. */
export const RESERVED_NAMESPACES = ['large', 'wide', 'narrow', 'overview-figure', 'story', 'anatomy', 'lane', 'map'];
export const inReservedNamespace = (id) => RESERVED_NAMESPACES.some((n) => id === n || id.startsWith(`${n}-`));
export const reservedId = (id) => inReservedNamespace(id) || RESERVED_IDS.some((r) => r === id || r.startsWith(`${id}-`));

/** What scripts/draft-map.mjs writes where a person has to write. */
export const TO_WRITE = 'To write:';

export const BLOCK_KINDS = {
  data: 'Data',
  algorithm: 'Algorithm',
  primitive: 'Primitive',
  construction: 'Construction',
  problem: 'Problem',
  property: 'Property',
  // The kinds of a map of Assay itself: its tools, and the parts of its
  // library.
  tool: 'Tool',
  library: 'Library part',
};
const ASSAY_KINDS = new Set(['tool', 'library']);

/* Edge types (plan §1.1). `target` is the kind the edge must end on, when it
   has one; `basis` says whether the edge must cite a claim or be marked as
   the author's reading. */
export const EDGE_TYPES = {
  uses: { label: 'uses', target: null, basis: false },
  instantiates: { label: 'instantiates', target: 'construction', basis: true },
  'reduces-to': { label: 'reduces to', target: 'problem', basis: true },
  assumes: { label: 'assumes', target: 'problem', basis: true },
};

/* The starting state's budgets (plan §1.0), in characters of source text.
   The browser probe measures the rendered lines; these keep the source
   honest before anything is drawn. */
export const BUDGETS = {
  summary: 160, // the one line above the map
  laneTitle: 28,
  blockTitle: 32, // a node's label
  purpose: 140, // a block's first view: one sentence
  goal: 200,
  // The story: a scheme in pictures, act by act, step by step.
  storyIntro: 240,
  actTitle: 24,
  actSummary: 200,
  stepTitle: 60,
  stepText: 360,
  analogy: 300,
  // The anatomy: what a key or a signature is made of.
  anatomyIntro: 300,
  partLabel: 28,
  partText: 200,
};

/* Status words are the verdict's to give. A goal or a purpose that says
   "proved" or "verified" would state a status no evidence decided. */
export const STATUS_WORDS = /\b(proved|proven|verified|machine[- ]checked|tested|formally\s+checked)\b/i;

const has = (registry, key) => typeof key === 'string' && Object.hasOwn(registry, key);

function plainLength(text) {
  return String(text).replace(/\$([^$]*)\$/g, '$1').replace(/[*`_]/g, '').trim().length;
}

function checkLine(value, at, budget, errors) {
  if (!isText(value)) { errors.push(`${at} is required`); return; }
  checkText(value, at, errors);
  const n = plainLength(value);
  if (n > budget) errors.push(`${at} is ${n} characters; the starting state allows ${budget}`);
}

const noStatus = (value, at, errors) => {
  if (isText(value) && STATUS_WORDS.test(value)) errors.push(`${at} says "${STATUS_WORDS.exec(value)[0]}"; a status is the verdict's to give, from the evidence`);
};

/* The story (docs/MAP_FORMAT.md): the scheme in pictures. Acts (make keys,
   sign, verify), each a few steps; a step is a figure, a title, a short
   text, optionally an analogy (marked as one on the page) and the exact
   statement (one tap away), and the blocks that implement it. */
function checkStory(m, blockIds, errors) {
  const s = m.story;
  if (!s || typeof s !== 'object' || Array.isArray(s)) { errors.push('story is an object with intro and acts'); return; }
  if (s.title !== undefined) checkLine(s.title, 'story.title', BUDGETS.stepTitle, errors);
  checkLine(s.intro, 'story.intro', BUDGETS.storyIntro, errors);
  noStatus(s.intro, 'story.intro', errors);
  if (!Array.isArray(s.acts) || s.acts.length === 0 || s.acts.length > 5) { errors.push('story.acts lists 1 to 5 acts'); return; }
  const acts = new Set();
  for (const [i, act] of s.acts.entries()) {
    const at = `story.acts[${i}]`;
    if (!act || typeof act !== 'object') { errors.push(`${at}: an act is an object`); continue; }
    if (!ID.test(act.id ?? '')) errors.push(`${at}: id must match [a-z][a-z0-9-]*`);
    else if (acts.has(act.id)) errors.push(`${at}: duplicate id ${act.id}`);
    else if (act.id === 'heading') errors.push(`${at}: id ${act.id} meets an id the page itself uses`);
    acts.add(act.id);
    checkLine(act.title, `${at}.title`, BUDGETS.actTitle, errors);
    checkLine(act.summary, `${at}.summary`, BUDGETS.actSummary, errors);
    noStatus(act.summary, `${at}.summary`, errors);
    if (!Array.isArray(act.steps) || act.steps.length === 0 || act.steps.length > 6) { errors.push(`${at}.steps lists 1 to 6 steps`); continue; }
    for (const [j, step] of act.steps.entries()) {
      const sat = `${at}.steps[${j}]`;
      if (!step || typeof step !== 'object') { errors.push(`${sat}: a step is an object`); continue; }
      checkLine(step.title, `${sat}.title`, BUDGETS.stepTitle, errors);
      checkLine(step.text, `${sat}.text`, BUDGETS.stepText, errors);
      noStatus(step.title, `${sat}.title`, errors);
      noStatus(step.text, `${sat}.text`, errors);
      // A story is told in pictures: every step has one.
      if (!step.figure) errors.push(`${sat}: a step has a figure`);
      else errors.push(...checkFigure(step.figure, `${sat}.figure`));
      if (step.analogy !== undefined) { checkLine(step.analogy, `${sat}.analogy`, BUDGETS.analogy, errors); noStatus(step.analogy, `${sat}.analogy`, errors); }
      if (step.exact !== undefined) {
        if (!Array.isArray(step.exact) || step.exact.length === 0) errors.push(`${sat}.exact is a list of text blocks`);
        else checkText(step.exact, `${sat}.exact`, errors);
      }
      if (step.blocks !== undefined) {
        if (!Array.isArray(step.blocks) || step.blocks.length === 0) errors.push(`${sat}.blocks lists block ids`);
        else for (const b of step.blocks) if (!blockIds.has(b)) errors.push(`${sat}.blocks: ${JSON.stringify(b)} is not a block of this map`);
      }
    }
  }
}

/* The anatomy: what a key or a signature is made of, drawn to scale from
   the parameter table. Each string names the size check whose parts it
   draws; the map gives every part a label, in the check's order. */
function checkAnatomy(m, blockIds, errors) {
  const a = m.anatomy;
  if (!a || typeof a !== 'object' || Array.isArray(a)) { errors.push('anatomy is an object with unit, perRow and strings'); return; }
  if (a.intro !== undefined) { checkLine(a.intro, 'anatomy.intro', BUDGETS.anatomyIntro, errors); noStatus(a.intro, 'anatomy.intro', errors); }
  if (a.unit !== 'byte' && a.unit !== 'bit') errors.push('anatomy.unit must be "byte" or "bit"');
  if (!Number.isInteger(a.perRow) || a.perRow < 8 || a.perRow > 8192) errors.push('anatomy.perRow must be a whole number of units, 8 to 8192');
  if (m.parameters === undefined) errors.push('anatomy needs the parameter table (parameters)');
  if (!Array.isArray(a.strings) || a.strings.length === 0 || a.strings.length > 4) { errors.push('anatomy.strings lists 1 to 4 strings'); return; }
  const seen = new Set();
  for (const [i, str] of a.strings.entries()) {
    const at = `anatomy.strings[${i}]`;
    if (!str || typeof str !== 'object') { errors.push(`${at}: a string is an object`); continue; }
    if (!ID.test(str.id ?? '')) errors.push(`${at}: id must match [a-z][a-z0-9-]*`);
    else if (seen.has(str.id)) errors.push(`${at}: duplicate id ${str.id}`);
    seen.add(str.id);
    checkLine(str.label, `${at}.label`, BUDGETS.partLabel, errors);
    if (!has(CHECKS, str.check)) errors.push(`${at}: check must be one of ${Object.keys(CHECKS).join(', ')}`);
    else if (typeof CHECKS[str.check].parts !== 'function') errors.push(`${at}: check ${str.check} does not say what its size is made of`);
    if (!Array.isArray(str.parts) || str.parts.length === 0) { errors.push(`${at}.parts lists the parts, in the check's order`); continue; }
    for (const [j, part] of str.parts.entries()) {
      const pat = `${at}.parts[${j}]`;
      if (!part || typeof part !== 'object') { errors.push(`${pat}: a part is an object`); continue; }
      if (typeof part.key !== 'string') errors.push(`${pat}: key names a part of the check`);
      checkLine(part.label, `${pat}.label`, BUDGETS.partLabel, errors);
      if (part.text !== undefined) { checkLine(part.text, `${pat}.text`, BUDGETS.partText, errors); noStatus(part.text, `${pat}.text`, errors); }
      if (part.role !== undefined && !ROLES.includes(part.role)) errors.push(`${pat}: role must be one of ${ROLES.join(', ')}`);
      if (part.block !== undefined && !blockIds.has(part.block)) errors.push(`${pat}: block ${JSON.stringify(part.block)} is not a block of this map`);
    }
  }
}

/** Problems with the shape of a map; empty when it is well formed. The
    join (joinMap) checks it against the evidence. */
export function checkMap(m, { concepts = [] } = {}) {
  const errors = [];
  if (!m || typeof m !== 'object') return ['map must be an object'];
  if (m.schema !== MAP_SCHEMA_ID) errors.push(`schema must be "${MAP_SCHEMA_ID}"`);
  if (typeof m.id !== 'string' || !ID.test(m.id)) errors.push('id must match [a-z][a-z0-9-]{0,39}');
  if (!isText(m.title)) errors.push('title is required');
  checkLine(m.summary, 'summary', BUDGETS.summary, errors);
  checkSearch(m.search, errors, m.subject === 'scheme' && isText(m.title) ? m.title : null);
  for (const k of ['title', 'description']) noStatus(m.search?.[k], `search.${k}`, errors);
  // What the evidence is about, said where the map starts (plan §1.0).
  if (m.scope !== undefined) checkLine(m.scope, 'scope', BUDGETS.summary, errors);
  if (!['scheme', 'assay'].includes(m.subject)) errors.push('subject must be "scheme" or "assay"');
  // A draft (scripts/draft-map.mjs) marks what its author still has to write.
  const walk = (v, at) => {
    if (typeof v === 'string') { if (v.includes(TO_WRITE)) errors.push(`${at} still says "${TO_WRITE}"; write it`); }
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, at ? `${at}.${k}` : k);
  };
  walk(m, '');

  if (m.order !== undefined && !Number.isInteger(m.order)) errors.push('order is an integer');
  // The derived snapshot the map is joined with (content/derived/<id>.json).
  if (m.derived !== undefined && !ID.test(m.derived ?? '')) errors.push('derived names a snapshot in content/derived/');
  if (m.subject === 'scheme') {
    // A scheme map is the scheme's page: what the schemes list shows of it.
    for (const k of ['family', 'standardisation']) {
      if (!isText(m[k])) errors.push(`${k} is required`);
      else checkText(m[k], k, errors);
    }
    if (!has(CONTENT_STATUSES, m.contentStatus)) errors.push(`contentStatus must be one of ${Object.keys(CONTENT_STATUSES).join(', ')}`);
    const spec = m.specification;
    if (!spec || !isText(spec.title) || !isText(spec.version) || !PUBLISHED.test(spec.date ?? '') || checkHref(spec.url) || !String(spec.url).startsWith('https://')) {
      errors.push('specification needs title, version, date (YYYY-MM-DD, or YYYY-MM when only the month is published) and an https url');
    }
  }
  for (const [key, s] of Object.entries(m.sources ?? {})) {
    if (!ID.test(key)) errors.push(`sources.${key}: key must match [a-z][a-z0-9-]*`);
    if (!s || !REPO.test(s.repository ?? '') || !COMMIT.test(s.commit ?? '')) errors.push(`sources.${key}: repository (owner/name) and a 40-hex commit are required`);
    if (s?.statusSource !== undefined && !/^[A-Za-z0-9_./-]+\.md$/.test(s.statusSource)) errors.push(`sources.${key}: statusSource must be a .md path in the repository`);
  }
  // Results cited from a source repository: the map's own claims, cited by
  // id like Assay's, grounded against that repository's API table.
  if (m.claims !== undefined) {
    if (!m.claims || typeof m.claims !== 'object' || Array.isArray(m.claims)) errors.push('claims must be an object of claims by id');
    else {
      for (const [id, c] of Object.entries(m.claims)) {
        if (!ID.test(id)) errors.push(`claims.${id}: id must match [a-z][a-z0-9-]*`);
        checkClaim(c, `claims.${id}`, m.sources ?? {}, errors);
      }
    }
  }
  const p = m.provenance;
  if (!p || !isText(p.author)) errors.push('provenance.author is required');
  if (p && p.reviewed !== undefined) checkReview(p.reviewed, 'provenance.reviewed', errors);

  if (m.icon !== undefined && !has(ICONS, m.icon)) errors.push(`icon must be one of ${Object.keys(ICONS).join(', ')}`);
  if (m.overview !== undefined) {
    if (!Array.isArray(m.overview?.text)) errors.push('overview.text is a list of text blocks');
    else checkText(m.overview.text, 'overview.text', errors);
    if (m.overview?.figure) errors.push(...checkFigure(m.overview.figure, 'overview.figure'));
    if (m.overview?.figureCaption !== undefined) checkText(m.overview.figureCaption, 'overview.figureCaption', errors);
  }
  if (m.errata !== undefined) {
    if (!Array.isArray(m.errata)) errors.push('errata is a list');
    for (const [i, e] of (Array.isArray(m.errata) ? m.errata : []).entries()) {
      if (!DATE.test(e?.date ?? '') || !isText(e?.text)) errors.push(`errata[${i}]: date (YYYY-MM-DD) and text are required`);
      else checkText(e.text, `errata[${i}].text`, errors);
      if (e?.block !== undefined && !(Array.isArray(m.blocks) && m.blocks.some((b) => b?.id === e.block))) errors.push(`errata[${i}]: block ${e.block} is not a block of this map`);
    }
  }
  if (m.parameters !== undefined) {
    const t = m.parameters;
    if (!isText(t?.caption) || !Array.isArray(t.columns) || !Array.isArray(t.rows)) errors.push('parameters needs caption, columns and rows');
    else {
      checkText(t.caption, 'parameters.caption', errors);
      const keys = t.columns.map((c) => c.key);
      for (const c of t.columns) if (!/^[a-z][A-Za-z0-9]*$/.test(c.key ?? '') || !isText(c.label)) errors.push('parameters.columns: each needs key and label');
      for (const [i, row] of t.rows.entries()) {
        for (const k of Object.keys(row)) if (!keys.includes(k)) errors.push(`parameters.rows[${i}]: unknown column ${k}`);
        for (const k of keys) if (!['string', 'number'].includes(typeof row[k])) errors.push(`parameters.rows[${i}].${k}: a string or number is required`);
      }
    }
  }

  const lanes = new Set();
  if (!Array.isArray(m.lanes) || m.lanes.length === 0) errors.push('lanes: at least one is required');
  for (const [i, l] of (Array.isArray(m.lanes) ? m.lanes : []).entries()) {
    if (!ID.test(l?.id ?? '')) errors.push(`lanes[${i}]: id must match [a-z][a-z0-9-]*`);
    else if (lanes.has(l.id)) errors.push(`lanes[${i}]: duplicate id ${l.id}`);
    lanes.add(l?.id);
    checkLine(l?.title, `lanes[${i}].title`, BUDGETS.laneTitle, errors);
  }

  const ids = new Set();
  if (!Array.isArray(m.blocks) || m.blocks.length === 0) errors.push('blocks: at least one is required');
  for (const [i, b] of (Array.isArray(m.blocks) ? m.blocks : []).entries()) {
    const at = `blocks[${i}]`;
    if (!b || typeof b !== 'object') { errors.push(`${at}: a block is an object`); continue; }
    if (!ID.test(b.id ?? '')) errors.push(`${at}: id must match [a-z][a-z0-9-]*`);
    else if (ids.has(b.id)) errors.push(`${at}: duplicate id ${b.id}`);
    else if (reservedId(b.id)) errors.push(`${at}: id ${b.id} meets an id the page itself uses (${RESERVED_IDS.join(', ')}, or an id beginning ${RESERVED_NAMESPACES.map((n) => `${n}-`).join(', ')}); choose another`);
    ids.add(b.id);
    checkLine(b.title, `${at}.title`, BUDGETS.blockTitle, errors);
    if (!has(BLOCK_KINDS, b.kind)) errors.push(`${at}: kind must be one of ${Object.keys(BLOCK_KINDS).join(', ')}`);
    else if (ASSAY_KINDS.has(b.kind) && m.subject !== 'assay') errors.push(`${at}: kind ${b.kind} is for a map of Assay`);
    if (b.owns !== undefined) {
      if (!Array.isArray(b.owns) || b.owns.length === 0) errors.push(`${at}.owns lists module and file patterns`);
      else for (const [k, p] of b.owns.entries()) { const e = checkPattern(p); if (e) errors.push(`${at}.owns[${k}]: ${e}`); }
      if (m.derived === undefined) errors.push(`${at}: owns needs the map's derived snapshot (derived)`);
    }
    if (!lanes.has(b.lane)) errors.push(`${at}: lane ${JSON.stringify(b.lane)} is not one of the map's lanes`);
    if (b.order !== undefined && !Number.isInteger(b.order)) errors.push(`${at}: order is an integer`);
    checkLine(b.purpose, `${at}.purpose`, BUDGETS.purpose, errors);
    if (isText(b.purpose) && STATUS_WORDS.test(b.purpose)) errors.push(`${at}.purpose says "${STATUS_WORDS.exec(b.purpose)[0]}"; a status is the verdict's to give, from the evidence`);
    // How: the same layers as a manifest's block.
    if (!BLOCK_STATUSES.includes(b.status)) errors.push(`${at}: status must be written or outline`);
    if (b.plain !== undefined) checkText(b.plain, `${at}.plain`, errors);
    if (b.precise !== undefined) checkText(b.precise, `${at}.precise`, errors);
    if (b.status === 'written' && (!Array.isArray(b.plain) || !Array.isArray(b.precise))) errors.push(`${at}: a written block has plain and precise layers`);
    if (b.status === 'written' && !isText(b.specRef)) errors.push(`${at}: a written block names the specification sections it follows (specRef)`);
    if (b.specRef !== undefined && !isText(b.specRef)) errors.push(`${at}: specRef must be text`);
    if (b.icon !== undefined && !has(ICONS, b.icon)) errors.push(`${at}: icon must be one of ${Object.keys(ICONS).join(', ')}`);
    if (b.figure) errors.push(...checkFigure(b.figure, `${at}.figure`));
    if (b.figureCaption !== undefined) checkText(b.figureCaption, `${at}.figureCaption`, errors);
    if (b.interactive !== undefined && !has(INTERACTIVE, b.interactive)) errors.push(`${at}: interactive must be one of ${Object.keys(INTERACTIVE).join(', ')}`);
    if (b.concept !== undefined && !concepts.includes(b.concept)) errors.push(`${at}: concept ${JSON.stringify(b.concept)} is not a concept page (content/concepts/)`);
    if (b.reviewed !== undefined) {
      checkReview(b.reviewed, `${at}.reviewed`, errors);
      if (b.status !== 'written') errors.push(`${at}: only a written block is reviewed`);
    }
    if (b.context !== undefined && (!Array.isArray(b.context) || !b.context.every((c) => typeof c === 'string'))) errors.push(`${at}.context lists claim ids`);
    const goalIds = new Set();
    if (b.goals !== undefined && !Array.isArray(b.goals)) errors.push(`${at}.goals is a list`);
    for (const [j, g] of (Array.isArray(b.goals) ? b.goals : []).entries()) {
      const gat = `${at}.goals[${j}]`;
      if (!g || typeof g !== 'object') { errors.push(`${gat}: a goal is an object`); continue; }
      if (!ID.test(g.id ?? '')) errors.push(`${gat}: id must match [a-z][a-z0-9-]*`);
      else if (goalIds.has(g.id)) errors.push(`${gat}: duplicate id ${g.id}`);
      goalIds.add(g.id);
      checkLine(g.text, `${gat}.text`, BUDGETS.goal, errors);
      if (isText(g.text) && STATUS_WORDS.test(g.text)) errors.push(`${gat}.text says "${STATUS_WORDS.exec(g.text)[0]}"; state the property, and let the evidence give its status`);
      if (g.establishedBy !== undefined && (!Array.isArray(g.establishedBy) || !g.establishedBy.every((c) => typeof c === 'string'))) errors.push(`${gat}.establishedBy lists claim ids`);
      if (g.check !== undefined && !has(CHECKS, g.check)) errors.push(`${gat}: check must be one of ${Object.keys(CHECKS).join(', ') || '(none)'}`);
      // Evidence read from the derived snapshot: a layer of the layering
      // check, recomputed here, and steps of the gates at the pin.
      if (g.layer !== undefined && !isText(g.layer)) errors.push(`${gat}.layer names a layer of the layering check`);
      if (g.gates !== undefined && (!Array.isArray(g.gates) || !g.gates.every(isText))) errors.push(`${gat}.gates lists steps of the gates`);
      if ((g.layer !== undefined || g.gates !== undefined) && m.derived === undefined) errors.push(`${gat}: layer and gates need the map's derived snapshot (derived)`);
      if (g.refutedBy !== undefined) {
        if (!Array.isArray(g.refutedBy)) errors.push(`${gat}.refutedBy is a list`);
        for (const [k, r] of (Array.isArray(g.refutedBy) ? g.refutedBy : []).entries()) {
          if (!isText(r?.text) || !DATE.test(r?.date ?? '') || checkHref(r?.url) || !String(r?.url).startsWith('https://')) errors.push(`${gat}.refutedBy[${k}] needs text, date (YYYY-MM-DD) and the https url of the publication`);
          else checkText(r.text, `${gat}.refutedBy[${k}].text`, errors);
        }
      }
    }
  }

  const types = Object.keys(EDGE_TYPES);
  const seen = new Set();
  if (m.edges !== undefined && !Array.isArray(m.edges)) errors.push('edges is a list');
  for (const [i, e] of (Array.isArray(m.edges) ? m.edges : []).entries()) {
    const at = `edges[${i}]`;
    if (!ids.has(e?.from)) errors.push(`${at}: from ${JSON.stringify(e?.from)} is not a block`);
    if (!ids.has(e?.to)) errors.push(`${at}: to ${JSON.stringify(e?.to)} is not a block`);
    if (e?.from === e?.to) errors.push(`${at}: an edge joins two different blocks`);
    if (!has(EDGE_TYPES, e?.type)) errors.push(`${at}: type must be one of ${types.join(', ')}`);
    const key = `${e?.from} ${e?.type} ${e?.to}`;
    if (seen.has(key)) errors.push(`${at}: duplicate edge ${key}`);
    seen.add(key);
    if (e?.basis !== undefined && typeof e.basis !== 'string') errors.push(`${at}: basis is a claim id`);
    if (e?.reading !== undefined && e.reading !== true) errors.push(`${at}: reading is true when present`);
    if (e?.basis !== undefined && e?.reading) errors.push(`${at}: an edge rests on a claim or is the author's reading, not both`);
    if (e?.note !== undefined) checkText(e.note, `${at}.note`, errors);
  }
  if (m.limits !== undefined) checkText(m.limits, 'limits', errors);
  if (m.story !== undefined) checkStory(m, ids, errors);
  if (m.anatomy !== undefined) checkAnatomy(m, ids, errors);
  return errors;
}

/** The anatomy joined with the parameter table: per parameter set, each
    string with its parts' lengths in the anatomy's unit, as the string's
    size check computes them. The map's parts must be the check's, in its
    order, so the drawing is the computation and nothing typed. */
function joinAnatomy(m, errors) {
  const a = m.anatomy;
  const per = a.unit === 'byte' ? 8n : 1n;
  const bySet = new Map();
  for (const [i, str] of a.strings.entries()) {
    const at = `anatomy.strings[${i}]`;
    let sets;
    try { sets = checkParts(str.check, m.parameters); } catch (e) { errors.push(`${at}: check ${str.check}: ${e.message}`); continue; }
    for (const { set, parts } of sets) {
      const keys = parts.map((p) => p.key);
      if (keys.join() !== str.parts.map((p) => p.key).join()) { errors.push(`${at}.parts: the check's parts are ${keys.join(', ')}, in that order`); break; }
      const uneven = parts.find((p) => p.bits % per !== 0n || p.bits <= 0n);
      if (uneven) { errors.push(`${at}: ${set}: part ${uneven.key} is ${uneven.bits} bits, not a whole number of ${a.unit}s`); break; }
      const joined = { id: str.id, label: str.label, parts: str.parts.map((p, j) => ({ ...p, length: Number(parts[j].bits / per) })) };
      joined.total = joined.parts.reduce((n, p) => n + p.length, 0);
      bySet.set(set, [...(bySet.get(set) ?? []), joined]);
    }
  }
  return { ...a, sets: [...bySet].map(([set, strings]) => ({ set, strings })) };
}

/** The evidence item a cited claim gives (verdict.mjs). */
function theoremEvidence(id, claim, assay) {
  return {
    kind: 'theorem',
    ref: id,
    claim,
    status: claim.status,
    // The table's words for the names the claim cites as results: the
    // definitions a theorem is about carry the table's "Definition", which
    // qualifies nothing.
    surface: Object.fromEntries(Object.entries(claim.surface ?? {}).filter(([d]) => !(claim.definitions ?? []).includes(d))),
    declarations: claim.declarations,
    module: claim.module,
    repository: claim.repository ?? assay.repository,
    commit: claim.commit ?? assay.commit,
    ...(claim.repository ? { label: claim.repository } : {}),
    ...(claim.assumption ? { assumption: claim.assumption } : {}),
  };
}

/** Problems with a claim used as evidence: it must be grounded, which
    scripts/ground.mjs records as the table's words for every declaration
    the table lists. */
function groundingProblems(id, claim) {
  const listed = claim.declarations.filter((d) => !(claim.supporting ?? []).includes(d));
  const missing = listed.filter((d) => typeof claim.surface?.[d] !== 'string');
  return missing.length ? [`claim ${id} is not grounded for ${missing.join(', ')}; run node scripts/ground.mjs --write`] : [];
}

/** Join a map with its evidence: { errors, model }. `library` is
    content/assay.json. The model carries, per block, each goal's evidence
    and verdict and the block's summary; per edge, its basis. The join fails
    (errors is not empty) on any contradiction between the overlay and the
    evidence. */
export function joinMap(m, { library, concepts = [], derived: snapshot = null, submission = null }) {
  const errors = checkMap(m, { concepts });
  if (errors.length) return { errors, model: null };
  const claims = library?.claims ?? {};
  const assay = library?.assay ?? {};
  // The derived snapshot must be the one the map names, read at the right
  // commit: for the map of Assay, the commit the claims are grounded at (two
  // pins on one page would disagree); for a scheme map, the commit its
  // submission points at.
  let owner = new Map();
  let shownEdges = [];
  let failing = [];
  let derived = null;
  if (m.derived !== undefined) {
    if (!snapshot || snapshot.id !== m.derived) return { errors: [`derived snapshot ${m.derived} is missing; run ${m.subject === 'assay' ? 'node scripts/ingest.mjs' : 'node scripts/submissions.mjs --write'}`], model: null };
    derived = joinable(snapshot);
    const pin = m.subject === 'assay' ? assay : submission;
    if (!pin) return { errors: [`derived snapshot ${m.derived}: a scheme map joins the snapshot of its submission (content/submissions/${m.id}.json), and there is none`], model: null };
    if (Boolean(derived.scheme) !== (m.subject === 'scheme')) return { errors: [`derived snapshot ${m.derived} is a snapshot of ${derived.scheme ? 'a scheme repository' : 'Assay'}; this is a map of ${m.subject === 'scheme' ? 'a scheme' : 'Assay'}`], model: null };
    if (derived.repository !== pin.repository || derived.commit !== pin.commit) {
      return { errors: [`derived snapshot ${m.derived} is of ${derived.repository}@${derived.commit}, not the pinned ${pin.repository}@${pin.commit}; run ${m.subject === 'assay' ? 'node scripts/ingest.mjs' : 'node scripts/submissions.mjs --write'}`], model: null };
    }
    const own = ownership(m.blocks, derived);
    errors.push(...own.errors);
    owner = own.owner;
    shownEdges = derivedEdges(derived, owner);
    // A scheme repository's gates qualify the verdicts that rest on its own
    // theorems; a scheme map cites Assay's claims only, so none do yet.
    failing = derived.scheme ? [] : failingGates(derived);
  }
  const blocksById = new Map(m.blocks.map((b) => [b.id, b]));
  const checkResults = new Map();
  const sourcedClaims = m.claims ?? {};
  for (const id of Object.keys(sourcedClaims)) if (has(claims, id)) errors.push(`claims.${id}: Assay's library has a claim of that id; choose another`);
  const cite = (id, at) => {
    // Only where the claim resolves comes from its source; its evidence
    // (status, declarations, grounding) is the claim's own, as checked.
    const src = has(sourcedClaims, id) ? m.sources[sourcedClaims[id].source] : null;
    const sourced = src ? { ...sourcedClaims[id], repository: src.repository, commit: src.commit } : null;
    const claim = sourced ?? (has(claims, id) ? claims[id] : null);
    if (!claim) { errors.push(`${at}: no claim ${id}, in Assay's library or the map's claims`); return null; }
    errors.push(...groundingProblems(id, claim).map((e) => `${at}: ${e}`));
    return claim;
  };

  const blocks = m.blocks.map((b, i) => {
    const at = `blocks[${i}]`;
    for (const [j, id] of (b.context ?? []).entries()) {
      // Context is what Assay's library says a block is; a source's own
      // results are evidence for goals, never context.
      if (has(sourcedClaims, id)) errors.push(`${at}.context[${j}]: ${id} is one of the map's claims; context cites Assay's library only`);
      else cite(id, `${at}.context[${j}]`);
    }
    const goals = (b.goals ?? []).map((g, j) => {
      const gat = `${at}.goals[${j}]`;
      const evidence = [];
      for (const [k, id] of (g.establishedBy ?? []).entries()) {
        const claim = cite(id, `${gat}.establishedBy[${k}]`);
        if (!claim) continue;
        // A definition, an interface or data says what a thing is; it cannot
        // establish a goal. It belongs in the block's context.
        if (CONTEXT_STATUSES.has(claim.status)) {
          errors.push(`${gat}.establishedBy[${k}]: claim ${id} is a ${claim.status}, which establishes nothing; list it in the block's context`);
          continue;
        }
        evidence.push(theoremEvidence(id, claim, assay));
      }
      if (g.check) {
        try {
          if (!checkResults.has(g.check)) checkResults.set(g.check, runCheck(g.check, m.parameters));
          const r = checkResults.get(g.check);
          evidence.push({ kind: 'check', ref: g.check, meets: r.meets, rows: r.rows.map((x) => ({ ...x, display: CHECKS[g.check].display ? CHECKS[g.check].display(x.value) : x.value })), source: 'the parameter table', formula: CHECKS[g.check].formula });
        } catch (e) {
          errors.push(`${gat}: check ${g.check}: ${e.message}`);
        }
      }
      if ((g.layer !== undefined || g.gates !== undefined) && derived?.scheme) {
        errors.push(`${gat}: layer and gates are read from Assay's own snapshot, for the map of Assay; a scheme map's goals cite claims and checks`);
      } else if (g.layer !== undefined) {
        try { evidence.push(layerEvidence(derived, g.layer)); } catch (e) { errors.push(`${gat}: ${e.message}`); }
      }
      for (const step of derived?.scheme ? [] : g.gates ?? []) {
        try { evidence.push(gateEvidence(derived, step)); } catch (e) { errors.push(`${gat}: ${e.message}`); }
      }
      for (const r of g.refutedBy ?? []) evidence.push({ kind: 'refutation', ref: r.url, text: r.text, url: r.url, date: r.date });
      // Rule 8: a gate failing at the pin qualifies every verdict on the
      // repository's theorems (verdict.mjs decides which).
      evidence.push(...failing);
      let verdict;
      try {
        verdict = goalVerdict(evidence);
      } catch (e) {
        errors.push(`${gat}: ${e.message}`);
        verdict = null;
      }
      return { ...g, evidence, verdict };
    });
    const verdicts = goals.map((g) => g.verdict).filter(Boolean);
    const summary = blockSummary(verdicts);
    // What the block is made of, from the snapshot.
    const made = derived && b.owns ? {
      modules: derived.modules.filter((x) => owner.get(x.name) === b.id),
      files: derived.files.filter((x) => owner.get(x.path) === b.id),
    } : null;
    return { ...b, goals, summary, summaryText: summaryText(summary), made };
  });

  const edges = (m.edges ?? []).map((e, i) => {
    const at = `edges[${i}]`;
    const spec = EDGE_TYPES[e.type];
    const to = blocksById.get(e.to);
    if (spec.target && to.kind !== spec.target) errors.push(`${at}: a ${e.type} edge ends on a ${spec.target} block; ${e.to} is a ${to.kind}`);
    if (spec.basis && e.basis === undefined && !e.reading) errors.push(`${at}: a ${e.type} edge cites the claim it rests on (basis), or is marked as the author's reading (reading: true)`);
    let basis = null;
    if (e.basis !== undefined) {
      const claim = cite(e.basis, `${at}.basis`);
      if (claim) {
        if (CONTEXT_STATUSES.has(claim.status) && spec.basis) errors.push(`${at}.basis: claim ${e.basis} is a ${claim.status}; a ${e.type} edge rests on a result`);
        basis = theoremEvidence(e.basis, claim, assay);
      }
    }
    // An edge between two blocks that own source must be one the source
    // shows, unless it is marked as the page's reading.
    let shown = null;
    if (m.derived !== undefined && e.type === 'uses') {
      const both = blocksById.get(e.from).owns && to.owns;
      shown = shownEdges.find((d) => d.from === e.from && d.to === e.to)?.shown ?? null;
      if (both && !shown && !e.reading) errors.push(`${at}: ${e.from} uses ${e.to}, but no import or workflow call in the source shows it; remove it, or mark it as the page's reading (reading: true)`);
    }
    return { ...e, label: spec.label, basis, shown };
  });
  // The edges the source shows and the overlay does not state are drawn too:
  // a map never hides a dependency.
  for (const d of shownEdges) {
    if (!edges.some((e) => e.from === d.from && e.to === d.to && e.type === 'uses')) edges.push({ ...d, label: EDGE_TYPES.uses.label, basis: null });
  }

  const anatomy = m.anatomy !== undefined ? joinAnatomy(m, errors) : null;
  return errors.length ? { errors, model: null } : { errors, model: { ...m, blocks, edges, ...(anatomy ? { anatomy } : {}), checks: Object.fromEntries(checkResults), derivedData: m.derived !== undefined ? derived : null } };
}

/** The text alternative of a map (plan §1.1): one sentence per lane
    listing its blocks, then one per edge. Each line is safe HTML (titles go
    through the inline markup), ready for a list item. */
export function mapOutline(model) {
  const strip = inline;
  const lines = [];
  for (const lane of model.lanes) {
    const blocks = model.blocks.filter((b) => b.lane === lane.id);
    if (!blocks.length) continue;
    lines.push(`${strip(lane.title)}: ${blocks.map((b) => `${strip(b.title)} (${BLOCK_KINDS[b.kind].toLowerCase()}; ${b.summaryText})`).join('; ')}.`);
  }
  const title = (id) => strip(model.blocks.find((b) => b.id === id).title);
  for (const e of model.edges) lines.push(`${title(e.from)} ${e.label} ${title(e.to)}${e.reading ? ' (the author’s reading)' : ''}.`);
  return lines;
}

