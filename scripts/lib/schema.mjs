/* The scheme manifest (version 1.1) and the concept page: what each page
   is made of, and the checks it must pass before anything is rendered. The
   formats are documented in docs/SCHEME_MANIFEST.md and
   docs/DEVELOPMENT.md; keep them in step.

   Submitted manifests are untrusted input. They are data only: text goes
   through the inline markup (scripts/lib/markup.mjs), diagrams through the
   declarative renderer (scripts/lib/figure.mjs), and interactive figures are
   named from this app's own registry. No field is ever copied into the page
   unescaped. */

import { inline, blocks, checkHref } from './markup.mjs';
import { checkFigure } from './figure.mjs';
import { ICONS } from './figures/icons.mjs';

export const SCHEMA_ID = 'assay-web/scheme@1.1';
/* Earlier versions a manifest may still declare. 1.1 added a block's
   `concept`; a 1.0 manifest is read the same way and may not use it. */
export const SCHEMA_IDS = ['assay-web/scheme@1', SCHEMA_ID];
export const CONCEPT_SCHEMA_ID = 'assay-web/concept@1';
export const STATUSES = {
  proved: 'Proved',
  assumption: 'Proved under assumption',
  tested: 'Tested',
  interface: 'Interface',
  definition: 'Definition',
  statement: 'Statement only',
  data: 'Data',
};
export const CONTENT_STATUSES = { outline: 'Outline', partial: 'Worked example, partly written', complete: 'Complete' };
export const BLOCK_STATUSES = ['written', 'outline'];
/* Interactive figures a manifest may name; their code is this app's. */
export const INTERACTIVE = {
  'seed-tree': 'GGM seed tree: which seeds a signer publishes',
  'identification-round': 'one identification round on a toy code over F_7, honest or cheating',
  'fiat-shamir': 'a message hashed to a fixed-weight challenge, and the challenges counted',
  'binary-field': 'one multiplication in F_2^8, the AES field, step by step',
  'kat-record': 'one known-answer test, from the NIST harness’s generator to each field of its .rsp record and the runner’s check on it',
  'security-level': 'a bound’s terms checked against a NIST category, as Assay’s security-level check does it',
};

export const ID = /^[a-z][a-z0-9-]{0,39}$/;
export const COMMIT = /^[0-9a-f]{40}$/;
export const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const MODULE = /^[A-Za-z0-9_]+(\/[A-Za-z0-9_]+)*\.lean$/;
const DECL = /^[A-Za-z_][\w']*(\.[A-Za-z_][\w']*)*$/;
export const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A publication's date: some, such as RFCs, give only the month. */
export const PUBLISHED = /^\d{4}-\d{2}(-\d{2})?$/;
const DATE_OR_YEAR = /^\d{4}(-\d{2}(-\d{2})?)?$/;

export const isText = (v) => typeof v === 'string' && v.trim().length > 0;

export function checkText(value, at, errors) {
  const local = [];
  if (Array.isArray(value)) blocks(value, local);
  else inline(value, local);
  for (const e of local) errors.push(`${at}: ${e}`);
}

/** A review record: who reviewed, when, and the commit of this repository
    whose text they read. scripts/check-reviews.mjs holds the record to that
    commit: a reviewed text that has changed since is no longer reviewed. */
export function checkReview(r, at, errors) {
  if (!r || typeof r !== 'object' || !isText(r.by) || !DATE.test(r.date ?? '') || !COMMIT.test(r.commit ?? '')) {
    errors.push(`${at} needs by, date (YYYY-MM-DD) and the 40-hex commit of this repository that was reviewed`);
  }
}

/** A claim, inline in a manifest or in content/assay.json. */
export function checkClaim(claim, at, sources, errors) {
  if (!claim || typeof claim !== 'object') { errors.push(`${at}: a claim is an object`); return; }
  if (!(claim.status in STATUSES)) errors.push(`${at}: status must be one of ${Object.keys(STATUSES).join(', ')}`);
  if (sources && !(claim.source in sources)) errors.push(`${at}: source ${JSON.stringify(claim.source)} is not in the manifest's sources`);
  if (typeof claim.module !== 'string' || !MODULE.test(claim.module)) errors.push(`${at}: module must be a .lean path`);
  if (!Array.isArray(claim.declarations) || claim.declarations.length === 0 || !claim.declarations.every((d) => DECL.test(d))) errors.push(`${at}: declarations must be Lean names`);
  if (claim.status === 'assumption' && !isText(claim.assumption)) errors.push(`${at}: a result proved under assumption names its assumption (assumption)`);
  if (claim.assumption !== undefined && claim.status !== 'assumption') errors.push(`${at}: only a result proved under assumption has an assumption`);
  if (!isText(claim.statement)) errors.push(`${at}: statement is required`);
  else checkText(claim.statement, `${at}.statement`, errors);
  // definitions: cited names Assay's table calls definitions; supporting:
  // cited names that are not headline results (not in the table). Both are
  // checked against the table by scripts/ground.mjs; here, only their shape.
  for (const k of ['definitions', 'supporting']) {
    const v = claim[k];
    if (v !== undefined && (!Array.isArray(v) || !v.every((d) => Array.isArray(claim.declarations) && claim.declarations.includes(d)))) errors.push(`${at}: ${k} lists some of the claim's own declarations`);
  }
  // surface: the table's status words per declaration, written by ground.mjs --write.
  if (claim.surface !== undefined && (typeof claim.surface !== 'object' || !Object.entries(claim.surface).every(([d, t]) => claim.declarations?.includes(d) && typeof t === 'string' && t.length <= 600))) {
    errors.push(`${at}: surface maps declarations to the status text of Assay's table`);
  }
}

/** Problems with a manifest; empty when it can be published. `library` is
    content/assay.json, whose claims a manifest may cite by id; `concepts`
    the ids of the concept pages a block may build on. */
export function checkManifest(m, library, concepts = []) {
  const errors = [];
  if (!m || typeof m !== 'object') return ['manifest must be an object'];
  if (!SCHEMA_IDS.includes(m.schema)) errors.push(`schema must be "${SCHEMA_ID}"`);
  if (typeof m.id !== 'string' || !ID.test(m.id)) errors.push('id must match [a-z][a-z0-9-]{0,39}');
  for (const k of ['name', 'family', 'summary', 'standardisation']) if (!isText(m[k])) errors.push(`${k} is required`);
  for (const k of ['summary', 'standardisation']) if (isText(m[k])) checkText(m[k], k, errors);
  checkSearch(m.search, errors, isText(m.name) ? m.name : null);
  if (!(m.contentStatus in CONTENT_STATUSES)) errors.push(`contentStatus must be one of ${Object.keys(CONTENT_STATUSES).join(', ')}`);

  const spec = m.specification;
  if (!spec || !isText(spec.title) || !isText(spec.version) || !DATE.test(spec.date ?? '') || checkHref(spec.url) || !String(spec.url).startsWith('https://')) {
    errors.push('specification needs title, version, date (YYYY-MM-DD) and an https url');
  }

  const sources = m.sources ?? {};
  for (const [key, s] of Object.entries(sources)) {
    if (!ID.test(key)) errors.push(`sources.${key}: key must match [a-z][a-z0-9-]*`);
    if (!s || !REPO.test(s.repository ?? '') || !COMMIT.test(s.commit ?? '')) errors.push(`sources.${key}: repository (owner/name) and a 40-hex commit are required`);
  }

  const p = m.provenance;
  if (!p || !isText(p.author)) errors.push('provenance.author is required');
  if (p && p.reviewed !== undefined) checkReview(p.reviewed, 'provenance.reviewed', errors);
  if (m.errata !== undefined) {
    if (!Array.isArray(m.errata)) errors.push('errata is a list');
    for (const [i, e] of (Array.isArray(m.errata) ? m.errata : []).entries()) {
      if (!DATE.test(e?.date ?? '') || !isText(e?.text)) errors.push(`errata[${i}]: date (YYYY-MM-DD) and text are required`);
      else checkText(e.text, `errata[${i}].text`, errors);
      if (e?.block !== undefined && !(m.blocks ?? []).some((b) => b.id === e.block)) errors.push(`errata[${i}]: block ${e.block} is not a block of this page`);
    }
  }

  if (!m.overview || !Array.isArray(m.overview.text)) errors.push('overview.text is required');
  else checkText(m.overview.text, 'overview.text', errors);
  if (m.overview?.figure) errors.push(...checkFigure(m.overview.figure, 'overview.figure'));

  if (m.parameters !== undefined) {
    const t = m.parameters;
    if (!isText(t.caption) || !Array.isArray(t.columns) || !Array.isArray(t.rows)) errors.push('parameters needs caption, columns and rows');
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

  const blockIds = new Set();
  if (!Array.isArray(m.blocks) || m.blocks.length === 0) errors.push('blocks: at least one building block is required');
  for (const [i, b] of (m.blocks ?? []).entries()) {
    const at = `blocks[${i}]`;
    if (!ID.test(b.id ?? '')) errors.push(`${at}: id must match [a-z][a-z0-9-]*`);
    else if (blockIds.has(b.id)) errors.push(`${at}: duplicate id ${b.id}`);
    blockIds.add(b.id);
    if (!isText(b.title)) errors.push(`${at}: title is required`);
    if (!BLOCK_STATUSES.includes(b.status)) errors.push(`${at}: status must be written or outline`);
    if (!Array.isArray(b.plain) || b.plain.length === 0) errors.push(`${at}: plain is required`);
    else checkText(b.plain, `${at}.plain`, errors);
    if (b.precise !== undefined) checkText(b.precise, `${at}.precise`, errors);
    if (b.status === 'written' && !Array.isArray(b.precise)) errors.push(`${at}: a written block has a precise layer`);
    if (b.status === 'written' && !isText(b.specRef)) errors.push(`${at}: a written block names the specification sections it follows (specRef)`);
    if (b.figure) errors.push(...checkFigure(b.figure, `${at}.figure`));
    if (b.interactive !== undefined && !(b.interactive in INTERACTIVE)) errors.push(`${at}: interactive must be one of ${Object.keys(INTERACTIVE).join(', ')}`);
    if (b.specRef !== undefined && !isText(b.specRef)) errors.push(`${at}: specRef must be text`);
    if (b.concept !== undefined) {
      if (m.schema !== SCHEMA_ID) errors.push(`${at}: concept needs schema "${SCHEMA_ID}"`);
      else if (!concepts.includes(b.concept)) errors.push(`${at}: concept ${JSON.stringify(b.concept)} is not a concept page (content/concepts/)`);
    }
    if (b.reviewed !== undefined) {
      checkReview(b.reviewed, `${at}.reviewed`, errors);
      if (b.status !== 'written') errors.push(`${at}: only a written block is reviewed`);
    }
    for (const [j, c] of (b.claims ?? []).entries()) {
      if (typeof c === 'string') {
        if (!library?.claims?.[c]) errors.push(`${at}.claims[${j}]: no Assay library claim ${c}`);
      } else checkClaim(c, `${at}.claims[${j}]`, sources, errors);
    }
  }
  if (m.limits !== undefined) checkText(m.limits, 'limits', errors);
  return errors;
}

/* A concept section's lead: one sentence, in plain words. The same status
   words a map's story may not use (scripts/lib/map.mjs). */
export const LEAD_BUDGET = 200;
const LEAD_STATUS_WORDS = /\b(proved|proven|verified|machine[- ]checked|tested|formally\s+checked)\b/i;

/** Problems with a concept page (content/concepts/<id>.json); empty when it
    can be published. A concept is written by this site's maintainers, not
    submitted: it cites only the claims of content/assay.json, by id, and its
    sections follow the references it lists. */
/* What a search result shows for a page (docs/DEVELOPMENT.md, "Search
   results"). A title past about 65 characters is cut, a description past
   about 160. The page's address and its name carry the rest. */
export const TITLE_SUFFIX = ' — Assay';
export const SEARCH_BUDGETS = { title: 65 - TITLE_SUFFIX.length, descriptionMin: 70, description: 160 };

/** Check a page's optional `search` field: { title, description }, plain
    text with no markup. `name` is the scheme's name, which both must hold. */
export function checkSearch(s, errors, name = null) {
  if (s === undefined) return;
  if (!s || typeof s !== 'object' || Array.isArray(s)) { errors.push('search is an object with title and description'); return; }
  for (const k of Object.keys(s)) if (k !== 'title' && k !== 'description') errors.push(`search.${k}: unknown field`);
  for (const k of ['title', 'description']) {
    if (!isText(s[k])) { errors.push(`search.${k} is required`); continue; }
    if (/[`*$[\]]/.test(s[k])) errors.push(`search.${k} is plain text, without markup`);
    if (s[k].length > SEARCH_BUDGETS[k]) errors.push(`search.${k} is ${s[k].length} characters; a search result shows about ${SEARCH_BUDGETS[k]}`);
    if (name && !s[k].includes(name)) errors.push(`search.${k} must name ${name}`);
  }
  if (isText(s.description) && s.description.length < SEARCH_BUDGETS.descriptionMin) errors.push(`search.description is ${s.description.length} characters; write at least ${SEARCH_BUDGETS.descriptionMin}`);
}

export function checkConcept(c, library) {
  const errors = [];
  if (!c || typeof c !== 'object') return ['concept must be an object'];
  if (c.schema !== CONCEPT_SCHEMA_ID) errors.push(`schema must be "${CONCEPT_SCHEMA_ID}"`);
  if (typeof c.id !== 'string' || !ID.test(c.id)) errors.push('id must match [a-z][a-z0-9-]{0,39}');
  for (const k of ['title', 'summary']) if (!isText(c[k])) errors.push(`${k} is required`);
  if (isText(c.summary)) checkText(c.summary, 'summary', errors);
  checkSearch(c.search, errors);
  if (!Number.isInteger(c.order)) errors.push('order is an integer');
  const refs = c.references ?? {};
  if (!Object.keys(refs).length) errors.push('references: at least one source the precise layers follow');
  for (const [key, r] of Object.entries(refs)) {
    if (!ID.test(key)) errors.push(`references.${key}: key must match [a-z][a-z0-9-]*`);
    if (!r || !isText(r.label) || !isText(r.title) || !DATE_OR_YEAR.test(String(r.date ?? '')) || checkHref(r.url) || !String(r.url).startsWith('https://')) errors.push(`references.${key}: label, title, date (YYYY, YYYY-MM or YYYY-MM-DD) and an https url are required`);
    if (r?.version !== undefined && !isText(r.version)) errors.push(`references.${key}: version must be text`);
  }
  const p = c.provenance;
  if (!p || !isText(p.author)) errors.push('provenance.author is required');
  if (p && p.reviewed !== undefined) checkReview(p.reviewed, 'provenance.reviewed', errors);
  if (c.intro !== undefined) checkText(c.intro, 'intro', errors);
  if (c.icon !== undefined && !Object.hasOwn(ICONS, c.icon)) errors.push(`icon must be one of ${Object.keys(ICONS).join(', ')}`);
  const ids = new Set();
  if (!Array.isArray(c.sections) || c.sections.length === 0) errors.push('sections: at least one is required');
  for (const [i, s] of (c.sections ?? []).entries()) {
    const at = `sections[${i}]`;
    if (!ID.test(s.id ?? '')) errors.push(`${at}: id must match [a-z][a-z0-9-]*`);
    else if (ids.has(s.id)) errors.push(`${at}: duplicate id ${s.id}`);
    ids.add(s.id);
    if (!isText(s.title)) errors.push(`${at}: title is required`);
    if (!BLOCK_STATUSES.includes(s.status)) errors.push(`${at}: status must be written or outline`);
    if (!Array.isArray(s.plain) || s.plain.length === 0) errors.push(`${at}: plain is required`);
    else checkText(s.plain, `${at}.plain`, errors);
    if (s.precise !== undefined) checkText(s.precise, `${at}.precise`, errors);
    if (s.status === 'written' && !Array.isArray(s.precise)) errors.push(`${at}: a written section has a precise layer`);
    if (s.status === 'written' && !isText(s.specRef)) errors.push(`${at}: a written section names the reference sections it follows (specRef)`);
    if (s.specRef !== undefined) {
      if (!isText(s.specRef)) errors.push(`${at}: specRef must be text`);
      else {
        checkText(s.specRef, `${at}.specRef`, errors);
        // Each [key] in a specRef names one of the page's references.
        for (const [, key] of s.specRef.matchAll(/\[([a-z][a-z0-9-]*)\]/g)) if (!(key in refs)) errors.push(`${at}: specRef cites [${key}], which is not in references`);
      }
    }
    if (s.figure) errors.push(...checkFigure(s.figure, `${at}.figure`));
    if (s.figureCaption !== undefined) {
      if (!s.figure) errors.push(`${at}: figureCaption needs a figure`);
      checkText(s.figureCaption, `${at}.figureCaption`, errors);
    }
    // The lead: the section in one plain sentence, shown before its picture.
    // A status is a cited claim's to give, never the lead's.
    if (s.lead !== undefined) {
      if (!isText(s.lead)) errors.push(`${at}: lead is one sentence of text`);
      else {
        checkText(s.lead, `${at}.lead`, errors);
        const n = s.lead.replace(/\$([^$]*)\$/g, '$1').replace(/[*`_]/g, '').trim().length;
        if (n > LEAD_BUDGET) errors.push(`${at}: lead is ${n} characters; a lead is one sentence of at most ${LEAD_BUDGET}`);
        if (LEAD_STATUS_WORDS.test(s.lead)) errors.push(`${at}: lead says "${LEAD_STATUS_WORDS.exec(s.lead)[0]}"; a status belongs to the claims the section cites`);
      }
    }
    if (s.interactive !== undefined && !(s.interactive in INTERACTIVE)) errors.push(`${at}: interactive must be one of ${Object.keys(INTERACTIVE).join(', ')}`);
    if (s.reviewed !== undefined) {
      checkReview(s.reviewed, `${at}.reviewed`, errors);
      if (s.status !== 'written') errors.push(`${at}: only a written section is reviewed`);
    }
    for (const [j, id] of (s.claims ?? []).entries()) {
      if (typeof id !== 'string' || !library?.claims?.[id]) errors.push(`${at}.claims[${j}]: no Assay library claim ${JSON.stringify(id)}`);
    }
  }
  if (c.limits !== undefined) checkText(c.limits, 'limits', errors);
  return errors;
}
