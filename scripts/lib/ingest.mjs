/* Reading Assay's source as data (plan §5): the parsers behind
   scripts/ingest.mjs, pure functions over file text, tested in
   scripts/test/ingest.test.mjs. Lean is read as text, as grounding reads
   it: imports, the module docstring and how many declarations a module
   has. That is approximate where Lean is clever (notation, `open`, proofs);
   nothing here reads a proof, and the map says only what imports show. */

import { stripLeanComments, declarations } from './lean.mjs';

export const DERIVED_SCHEMA_ID = 'assay-web/derived@1';

/** A module's name from its path: Assay/Kat/Hex.lean is Assay.Kat.Hex. */
export function moduleName(path) {
  if (!/^[A-Z][\w]*(\/[A-Z][\w]*)*\.lean$/.test(path)) throw new Error(`${path} is not a module path`);
  return path.slice(0, -'.lean'.length).split('/').join('.');
}

/** The modules a Lean file imports, in order. */
export function leanImports(src) {
  const out = [];
  for (const line of stripLeanComments(src).split('\n')) {
    const m = /^(?:public\s+)?(?:meta\s+)?import\s+(.+)$/.exec(line.trim());
    if (m) for (const name of m[1].trim().split(/\s+/)) out.push(name);
  }
  return out;
}

/** A module's docstring, `/-! … -/`, as { title, summary }: its `#` heading
    and its first paragraph, whitespace collapsed. Empty strings when the
    module has none. The text is the module's own, shown as a quote. */
export function moduleDoc(src) {
  const start = src.indexOf('/-!');
  if (start < 0) return { title: '', summary: '' };
  const end = src.indexOf('-/', start + 3);
  const body = src.slice(start + 3, end < 0 ? undefined : end);
  const paragraphs = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  let title = '';
  if (paragraphs[0]?.startsWith('# ')) title = paragraphs.shift().split('\n')[0].slice(2).trim();
  const summary = (paragraphs.find((p) => !/^[*-]\s/.test(p)) ?? '').replace(/\s+/g, ' ');
  return { title, summary };
}

/** The layers of scripts/check_layering.sh, as the script states them:
    [{ name, allowed, paths }], `allowed` the regular expression an import
    must match (POSIX extended, which these patterns share with JavaScript).
    The script is the rule; this reads it, so the check this site recomputes
    is the one Assay's CI runs. */
export function parseLayering(src) {
  const joined = src.replace(/\\\n\s*/g, ' ');
  const layers = [];
  for (const line of joined.split('\n')) {
    const m = /^check\s+"([^"]+)"\s+'([^']+)'\s+(.+)$/.exec(line.trim());
    if (!m) continue;
    const paths = m[3].trim().split(/\s+/);
    if (!paths.every((p) => /^Assay(\/[\w]+)*(\.lean)?$/.test(p))) throw new Error(`layer ${m[1]}: unexpected paths ${m[3]}`);
    layers.push({ name: m[1], allowed: m[2], paths });
  }
  return layers;
}

/** The files a layer covers: those under a listed directory, or listed. */
export function layerCovers(layer, path) {
  return layer.paths.some((p) => (p.endsWith('.lean') ? path === p : path.startsWith(`${p}/`)));
}

/** Recompute one layer of the layering check over the derived modules:
    { files, imports, offending: [{ module, import }] }. The pattern is the
    script's, applied as grep -E applies it: unanchored, on the text after
    `import`. */
export function checkLayer(layer, modules) {
  const allowed = new RegExp(`^(?:${layer.allowed})`);
  const covered = modules.filter((m) => layerCovers(layer, m.path));
  const offending = [];
  let imports = 0;
  for (const m of covered) {
    for (const i of m.imports) {
      imports += 1;
      if (!allowed.test(i)) offending.push({ module: m.name, import: i });
    }
  }
  return { files: covered.length, imports, offending };
}

/** The steps of the shared gates' workflow (.github/workflows/assay-gates.yml),
    in order: [{ name }]. Read from the job's `- name:` lines. */
export function parseGateSteps(src) {
  const steps = [];
  let inSteps = false;
  for (const line of src.split('\n')) {
    if (/^\s{4}steps:\s*$/.test(line)) { inSteps = true; continue; }
    if (!inSteps) continue;
    const m = /^\s{6}- name:\s*(.+?)\s*$/.exec(line);
    if (m) steps.push({ name: m[1].replace(/^["']|["']$/g, '') });
  }
  return steps;
}

/** The scheme contract of the template's plan (template/docs/PLAN.md):
    [{ n, item }] from its numbered table. */
export function parseContract(src) {
  const at = src.indexOf('## The scheme contract');
  if (at < 0) return [];
  const rows = [];
  for (const line of src.slice(at).split('\n').slice(1)) {
    if (/^## /.test(line)) break;
    const m = /^\|\s*(\d+)\s*\|\s*(.+?)\s*\|[^|]*\|\s*$/.exec(line);
    if (m) rows.push({ n: Number(m[1]), item: m[2] });
  }
  return rows;
}

/** One module as derived data. */
export function deriveModule(path, src) {
  const { title, summary } = moduleDoc(src);
  return { name: moduleName(path), path, imports: leanImports(src), title, summary, declarations: declarations(src).size };
}

/* The leading comment of a script or a C file, after the licence header:
   its first paragraph, whitespace collapsed. A Python file's docstring
   counts as its leading comment. */
const LICENCE = /Copyright|ABSOLUTELY NO WARRANTY|free software|under certain conditions|machine-checked cryptographic reference specifications/;
export function leadingComment(src) {
  const lines = src.replace(/^#!.*\n/, '').split('\n');
  const text = [];
  let inDoc = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (inDoc) {
      if (line.includes('"""')) { text.push(line.replace(/"""/g, '')); break; }
      text.push(line);
      continue;
    }
    if (line.startsWith('"""')) {
      const rest = line.slice(3);
      if (rest.includes('"""')) { text.push(rest.replace(/"""/g, '')); break; }
      inDoc = true;
      text.push(rest);
      continue;
    }
    const m = /^(?:#|\/\/|\/\*+|\*\/?|\*)\s?(.*)$/.exec(line);
    if (m) { text.push(m[1].replace(/\*\/\s*$/, '')); continue; }
    if (line === '') { text.push(''); continue; }
    break;
  }
  const paragraphs = text.join('\n').split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const first = paragraphs.find((p) => !LICENCE.test(p) && !/^Usage\b/.test(p)) ?? '';
  // A paragraph that introduces a list or an example is cut there; say so.
  return first.endsWith(':') ? `${first.slice(0, -1)} …` : first;
}

/** The reusable workflows of `repository` a workflow calls (`uses:
    ./.github/workflows/x.yml`, or `owner/name/.github/workflows/x.yml@ref`
    naming that repository), as paths in it. A workflow of another
    repository is not one of its files. */
export function workflowUses(src, repository) {
  const out = [];
  for (const m of src.matchAll(/^\s*(?:-\s*)?uses:\s*(\.\/|([\w.-]+\/[\w.-]+)\/)(\.github\/workflows\/[\w.-]+\.ya?ml)(?:@\S+)?\s*$/gm)) {
    if (m[1] === './' || m[2] === repository) out.push(m[3]);
  }
  return out;
}

/** The `test-command` a workflow passes to the gates (a folded `>-` block
    or one line), as its commands: [command], split on `&&`. Empty when it
    passes none. */
export function testCommand(src) {
  const lines = src.split('\n');
  const at = lines.findIndex((l) => /^\s*test-command:/.test(l));
  if (at < 0) return [];
  const first = lines[at].replace(/^\s*test-command:\s*/, '');
  let text = first;
  if (/^[>|]-?\s*$/.test(first)) {
    const indent = lines[at].search(/\S/);
    const body = [];
    for (const l of lines.slice(at + 1)) {
      if (l.trim() && l.search(/\S/) <= indent) break;
      body.push(l.trim());
    }
    text = body.join(' ');
  }
  return text.replace(/^["']|["']$/g, '').split('&&').map((c) => c.trim()).filter(Boolean);
}

/* The files of the framework outside the library that a map can own:
   the template, the gates, the differential driver and the workflows. */
export const TRACKED = ['template/', 'gates/', 'differential/', '.github/workflows/'];
const TRACKED_EXT = /\.(lean|ya?ml|sh|py|c|h|md)$/;

/** Whether a path is a tracked framework file. */
export function isTracked(path) {
  return TRACKED.some((t) => path.startsWith(t)) && TRACKED_EXT.test(path);
}

/** One framework file as derived data. */
export function deriveFile(path, src, repository) {
  const out = { path };
  const base = path.split('/').pop();
  if (path.endsWith('.lean')) {
    out.imports = leanImports(src);
    out.summary = moduleDoc(src).summary;
  } else if (/\.ya?ml$/.test(path)) {
    out.uses = workflowUses(src, repository);
    const tests = testCommand(src);
    if (tests.length) out.testCommand = tests;
    out.summary = leadingComment(src);
  } else if (!path.endsWith('.md')) {
    // "name.py - what it does": the file's name says nothing the link does not.
    const c = leadingComment(src);
    const own = `${base} - `;
    out.summary = c.startsWith(own) ? c[own.length].toUpperCase() + c.slice(own.length + 1) : c;
  }
  return out;
}
