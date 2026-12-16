/* A scheme repository read as data (plan §5): a repository made from Assay's
   template (Assay docs/DEVELOPMENT.md §4.6), at one commit. Pure functions
   over the repository's files; scripts/ingest-scheme.mjs checks the
   repository out and calls deriveScheme, and scripts/lib/report.mjs turns
   the result into the author's feedback report. Reading Lean as text is
   approximate (plan §5, decision D1): names are found by their declaring
   lines, statements up to their `:=`, and a statement's hypotheses by their
   binders, never by elaboration. Tested on a repository made by Assay's
   scripts/new_scheme_repo.sh, holding no scheme
   (scripts/test/fixtures/assay-example/). */

import { moduleName, leanImports, moduleDoc } from './ingest.mjs';
import { declarations, declarationStatement, bodyStart } from './lean.mjs';
import { parseApiSurface, statusCategory } from './api-surface.mjs';

export const SCHEME_DERIVED_SCHEMA_ID = 'assay-web/scheme-derived@1';
export const ASSAY_REPOSITORY = 'swva-technologies/assay';
const COMMIT = /^[0-9a-f]{40}$/;

/** lakefile.lean: the package, Assay's pin, and the Lean libraries with the
    module roots their globs name. */
export function parseLakefile(src) {
  const pkg = /^\s*package\s+([\w«»]+)/m.exec(src)?.[1] ?? null;
  const req = /^\s*require\s+assay\s+from\s+git\s+"([^"]+)"\s*@\s*"([^"]+)"/m.exec(src);
  const libraries = [];
  const lines = src.split('\n');
  lines.forEach((line, i) => {
    const m = /^lean_lib\s+([\w«»]+)/.exec(line);
    if (!m) return;
    // Its body: the indented lines that follow, up to the next top-level line.
    let body = line;
    for (let j = i + 1; j < lines.length && (lines[j].trim() === '' || /^\s/.test(lines[j])); j += 1) body += `\n${lines[j]}`;
    const roots = [...body.matchAll(/\.(?:andSubmodules|submodules|one)\s+`([\w.]+)/g)].map((g) => g[1]);
    libraries.push({ name: m[1], roots: roots.length ? roots : [m[1]] });
  });
  return { package: pkg, assay: req ? { url: req[1], rev: req[2] } : null, libraries };
}

/** Assay's pin in lakefile.lean against lake-manifest.json, and the gates
    workflow's pin against both (Assay §4.4: "pin the workflow to the same
    commit"). Problems, as sentences; empty when they agree. */
export function pinProblems(lake, manifest, workflows) {
  const problems = [];
  if (!lake.assay) return ['lakefile.lean does not require Assay from git at a commit'];
  if (!COMMIT.test(lake.assay.rev)) problems.push(`lakefile.lean pins Assay at "${lake.assay.rev}", not a full commit hash`);
  if (!/^https:\/\/github\.com\/swva-technologies\/assay(?:\.git)?$/.test(lake.assay.url)) problems.push(`lakefile.lean requires Assay from ${lake.assay.url}, not ${ASSAY_REPOSITORY}`);
  const entry = (manifest?.packages ?? []).find((p) => p.name === 'assay');
  if (!entry) problems.push('lake-manifest.json has no entry for assay');
  else if (entry.rev !== lake.assay.rev) problems.push(`lake-manifest.json locks Assay at ${String(entry.rev).slice(0, 7)}, lakefile.lean pins ${lake.assay.rev.slice(0, 7)}`);
  for (const [path, src] of workflows) {
    for (const m of src.matchAll(/uses:\s*swva-technologies\/assay\/\.github\/workflows\/assay-gates\.yml@(\S+)/g)) {
      if (m[1] !== lake.assay.rev) problems.push(`${path} runs the gates at ${m[1].slice(0, 7)}, lakefile.lean pins Assay at ${lake.assay.rev.slice(0, 7)}`);
    }
  }
  return problems;
}

/** A one-line YAML scalar as its value: '…' (with '' for a quote), "…"
    (with the JSON escapes YAML shares), or plain text up to a comment. A
    block scalar (| or >) or anything else this does not read comes back as
    the text itself, which is not empty, so the report does not call a
    command missing that may be there. */
export function yamlScalar(raw) {
  const t = raw.trim();
  let m = /^'((?:[^']|'')*)'\s*(?:#.*)?$/.exec(t);
  if (m) return m[1].replace(/''/g, "'");
  m = /^("(?:[^"\\]|\\.)*")\s*(?:#.*)?$/.exec(t);
  if (m) { try { return JSON.parse(m[1]); } catch { return m[1]; } }
  if (t.startsWith('#')) return '';
  return t.replace(/\s+#.*$/, '').trim();
}

/** The gates workflow's inputs as the repository passes them: roots,
    test-command, differential-command (empty when absent). */
export function gatesInputs(src) {
  const at = src.search(/uses:\s*swva-technologies\/assay\/\.github\/workflows\/assay-gates\.yml@/);
  if (at < 0) return null;
  const get = (k) => yamlScalar(new RegExp(`^\\s*${k}:[ \\t]*(.*)$`, 'm').exec(src.slice(at))?.[1] ?? '');
  return { roots: get('roots'), testCommand: get('test-command'), differentialCommand: get('differential-command') };
}

/** docs/PLAN.md: the target table ({ item: value }) and the scheme contract
    with each item's status as the author writes it ([{ n, item, status }];
    status '' when the cell is empty). */
export function parsePlan(src) {
  const section = (title) => {
    const at = src.indexOf(`## ${title}`);
    if (at < 0) return [];
    const out = [];
    for (const line of src.slice(at).split('\n').slice(1)) {
      if (/^## /.test(line)) break;
      if (line.startsWith('|') && !/^\|[\s|:-]+$/.test(line)) out.push(line.split('|').slice(1, -1).map((c) => c.trim()));
    }
    return out.slice(1); // the header row
  };
  const target = Object.fromEntries(section('Target').filter((r) => r.length >= 2).map(([k, v]) => [k, v]));
  const contract = section('The scheme contract')
    .filter((r) => r.length >= 3 && /^\d+$/.test(r[0]))
    .map(([n, item, status]) => ({ n: Number(n), item, status }));
  return { target, contract };
}

/** Whether an item's status cell says it is done. The template writes
    "done"; anything else, empty included, is open. */
export const isDone = (status) => /^done\b/i.test(status.trim());

/** scripts/HeadlineStatements.lean: each `example` and the theorem that
    proves it, with the statement text, whitespace-normalized. */
export function parseHeadlines(src) {
  const code = src.replace(/\/-[\s\S]*?-\//g, ' ').replace(/--[^\n]*/g, ' ');
  const out = [];
  const starts = [...code.matchAll(/\bexample\b/g)].map((m) => m.index);
  starts.forEach((start, i) => {
    const text = code.slice(start + 'example'.length, starts[i + 1] ?? code.length);
    // The body starts at the first := outside brackets, so a named argument
    // such as (ε := 1) in the statement is not taken for the proof.
    const body = bodyStart(text);
    if (body < 0) return;
    const proof = /^:=\s*(?:by\s+(?:exact\s+)?)?(@?[A-Za-z_\u00C0-\uFFFF][\w.'\u00C0-\uFFFF]*)/.exec(text.slice(body));
    if (proof) out.push({ statement: text.slice(0, body).replace(/\s+/g, ' ').trim(), proof: proof[1].replace(/^@/, '') });
  });
  return out;
}

/** The hypotheses a statement names: explicit binders whose names follow the
    convention for hypotheses (h-prefixed: `hHard`, `h₁`), with their types.
    Text, not elaboration: a hypothesis hidden behind a definition is not
    seen, and the report says that it lists named binders. */
export function hypotheses(statement) {
  const out = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i < statement.length; i += 1) {
    const c = statement[i];
    if (c === '(' && depth === 0) start = i;
    if (c === '(' || c === '[' || c === '{') depth += 1;
    if (c === ')' || c === ']' || c === '}') {
      depth -= 1;
      if (c === ')' && depth === 0 && start >= 0) {
        const m = /^\(\s*((?:h[\w'₀-₉]*\s+)*h[\w'₀-₉]*)\s*:\s*([\s\S]+)\)$/.exec(statement.slice(start, i + 1));
        if (m) for (const name of m[1].split(/\s+/)) out.push({ name, type: m[2].trim() });
        start = -1;
      }
    }
  }
  return out;
}

/* A record's fields: its text split at commas outside strings and brackets. */
function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let str = false;
  let cur = '';
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (str) {
      if (c === '\\') { cur += c + (text[i + 1] ?? ''); i += 1; continue; }
      if (c === '"') str = false;
    } else if (c === '"') str = true;
    else if ('([{⟨'.includes(c)) depth += 1;
    else if (')]}⟩'.includes(c)) depth -= 1;
    else if (c === ',' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

/** Parameter sets written as records in the list allParamSets
    ({ name := "…", publicKeyBytes := 1, … }). Data the report lists; a
    record it cannot read is skipped and counted. */
export function parseParamSets(src) {
  const at = /\bdef\s+allParamSets\b[^:]*:[^=]*:=\s*(\[[\s\S]*?\])/.exec(src.replace(/--[^\n]*/g, ''));
  if (!at) return { sets: [], unread: 0, found: false };
  const sets = [];
  let unread = 0;
  for (const rec of at[1].matchAll(/\{([^{}]*)\}/g)) {
    // Every field must be a string literal or a decimal number, written out
    // in full; a record with an expression (2 * 16, 0x40) is not read at all,
    // so no truncated value is ever reported as data.
    const fields = {};
    let ok = true;
    for (const part of splitTopLevel(rec[1])) {
      const f = /^\s*(\w+)\s*:=\s*("(?:[^"\\]|\\.)*"|\d+)\s*$/.exec(part);
      if (!f) { ok = false; break; }
      fields[f[1]] = f[2].startsWith('"') ? JSON.parse(f[2]) : Number(f[2]);
    }
    if (ok && typeof fields.name === 'string') sets.push(fields); else unread += 1;
  }
  return { sets, unread, found: true };
}

const nameMatches = (full, token) => full === token || full.endsWith(`.${token}`);

/** Everything the report and a map need from one commit of a scheme
    repository. `files` maps repository paths to their text (only the files
    this reads: lakefile.lean, lake-manifest.json, docs/, scripts/, the
    workflows and the library's .lean files). */
export function deriveScheme({ repository, commit, files }) {
  const read = (p) => files.get(p) ?? null;
  const lake = parseLakefile(read('lakefile.lean') ?? '');
  let manifest = null;
  try { manifest = JSON.parse(read('lake-manifest.json') ?? 'null'); } catch { manifest = null; }
  const workflows = [...files].filter(([p]) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p)).sort(([a], [b]) => a.localeCompare(b));
  const roots = lake.libraries.flatMap((l) => l.roots);
  const inRoots = (p) => p.endsWith('.lean') && roots.some((r) => { const d = r.split('.').join('/'); return p === `${d}.lean` || p.startsWith(`${d}/`); });
  const leanPaths = [...files.keys()].filter(inRoots).sort();
  const sources = new Map(leanPaths.map((p) => [p, read(p)]));
  const modules = leanPaths.map((p) => {
    const src = sources.get(p);
    const { title, summary } = moduleDoc(src);
    const decls = declarations(src);
    return { name: moduleName(p), path: p, imports: leanImports(src), title, summary, declarations: [...decls].map(([name, line]) => ({ name, line })) };
  });
  /* A name the API table lists, resolved within the modules its row names
     (all modules when the row names none): the declaration of exactly that
     name, else the one declaration whose name ends with it. Two candidates
     and no exact match resolve to none, rather than to whichever sorts
     first. */
  const where = (name, rowModules = []) => {
    const scope = rowModules.length ? modules.filter((m) => rowModules.some((r) => m.path === r || m.path.endsWith(`/${r}`))) : modules;
    const all = scope.flatMap((m) => m.declarations.map((d) => ({ module: m.path, name: d.name, line: d.line })));
    const exact = all.filter((d) => d.name === name);
    if (exact.length === 1) return exact[0];
    const suffix = all.filter((d) => nameMatches(d.name, name));
    return exact.length === 0 && suffix.length === 1 ? suffix[0] : null;
  };

  const api = parseApiSurface(read('docs/API_SURFACE.md') ?? '');
  const headlines = parseHeadlines(read('scripts/HeadlineStatements.lean') ?? '');
  const surface = api.flatMap((row) => row.names.map((token) => {
    const found = where(token, row.modules);
    const category = row.definitions.some((d) => nameMatches(token, d)) ? 'definition' : row.category;
    const statement = found ? declarationStatement(sources.get(found.module), found.name) : '';
    return {
      name: found?.name ?? token,
      listedAs: token,
      modules: row.modules,
      status: row.status,
      category,
      found,
      statement,
      hypotheses: category === 'assumption' ? hypotheses(statement) : [],
      frozen: headlines.some((hl) => found && nameMatches(found.name, hl.proof)),
    };
  }));

  const params = parseParamSets([...sources].find(([p]) => /\/Parameters\.lean$/.test(p))?.[1] ?? '');
  const plan = parsePlan(read('docs/PLAN.md') ?? '');
  const gates = workflows.map(([, src]) => gatesInputs(src)).find(Boolean) ?? null;
  return {
    schema: SCHEME_DERIVED_SCHEMA_ID,
    repository,
    commit,
    package: lake.package,
    assay: lake.assay,
    libraries: lake.libraries,
    pinProblems: pinProblems(lake, manifest, workflows),
    modules,
    surface,
    unlistedHeadlines: headlines.filter((hl) => !surface.some((s) => s.found && nameMatches(s.found.name, hl.proof))).map((hl) => hl.proof),
    headlines,
    paramSets: params,
    plan,
    gates,
  };
}

/** The order in which a status weakens: a row moving right has weakened. */
export const STATUS_STRENGTH = ['proved', 'assumption', 'tested', 'statement'];

/** What changed between two snapshots of the same repository that the author
    should see: Assay's pin, declarations the table listed that no longer
    exist, statuses that weakened, headline statements that changed. */
export function drift(previous, current) {
  if (!previous) return null;
  const out = { from: previous.commit, to: current.commit, assay: null, removed: [], weakened: [], changed: [] };
  if (previous.assay?.rev !== current.assay?.rev) out.assay = { from: previous.assay?.rev ?? null, to: current.assay?.rev ?? null };
  for (const p of previous.surface) {
    if (!p.found) continue;
    const c = current.surface.find((s) => s.found?.name === p.found.name);
    if (!c) {
      const gone = !current.modules.some((m) => m.declarations.some((d) => d.name === p.found.name));
      out.removed.push({ name: p.found.name, from: p.status, still: gone ? 'no longer declared' : 'no longer in the table' });
      continue;
    }
    const a = STATUS_STRENGTH.indexOf(p.category);
    const b = STATUS_STRENGTH.indexOf(c.category);
    if (a >= 0 && (b < 0 || b > a)) out.weakened.push({ name: c.found.name, from: p.status, to: c.status });
    if (p.statement && c.statement && p.statement !== c.statement) out.changed.push({ name: c.found.name, from: p.statement, to: c.statement });
  }
  return out;
}

export { statusCategory };
