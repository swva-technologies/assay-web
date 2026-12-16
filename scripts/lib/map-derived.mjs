/* A map joined with derived data (plan §4): what a repository's source says
   about the blocks a map draws. A block owns modules and files; the edges
   between owning blocks come from imports and workflow calls, never from
   the overlay; a goal can cite a layer of the layering check, recomputed
   here over the imports, or steps of the gates, as they ended in the
   repository's own CI at the pinned commit.

   Ownership patterns:
     Assay.Kat            one module
     Assay.Kat.*          every module below Assay.Kat
     template/            every tracked file under a directory
     gates/axiom_audit.sh one tracked file
   The most specific pattern wins: a module named exactly beats a prefix,
   and a longer prefix beats a shorter one. */

import { checkLayer } from './ingest.mjs';
import { SCHEME_DERIVED_SCHEMA_ID } from './scheme-repo.mjs';

/** A snapshot in the shape the join reads. Assay's own (scripts/ingest.mjs)
    already is; a scheme repository's (scripts/lib/scheme-repo.mjs) gives
    its modules and their imports, and no other files, layers or gates: a
    scheme map's blocks own modules, and its goals cite no layer or gate
    (the join refuses them). `label` names the repository in the page. */
export function joinable(snapshot) {
  if (snapshot?.schema !== SCHEME_DERIVED_SCHEMA_ID) return { label: 'Assay', ...snapshot };
  return {
    id: snapshot.id,
    scheme: true,
    label: snapshot.repository,
    repository: snapshot.repository,
    commit: snapshot.commit,
    modules: snapshot.modules.map((m) => ({ name: m.name, path: m.path, imports: m.imports, title: m.title, declarations: m.declarations.length })),
    files: [],
    sources: {},
  };
}

const MODULE_PATTERN = /^[A-Z][\w]*(\.[A-Z][\w]*)*(\.\*)?$/;
const FILE_PATTERN = /^[\w.-]+(\/[\w.-]+)*\/?$/;

export function checkPattern(p) {
  if (typeof p !== 'string') return 'a pattern is a string';
  if (p.includes('/')) return FILE_PATTERN.test(p) && !p.split('/').includes('..') ? null : 'a file pattern is a path, or a directory ending in /';
  return MODULE_PATTERN.test(p) ? null : 'a module pattern is a module name, optionally ending in .*';
}

function rank(pattern, name) {
  if (pattern.endsWith('.*')) return name.startsWith(pattern.slice(0, -1)) ? pattern.length : -1;
  if (pattern.endsWith('/')) return name.startsWith(pattern) ? pattern.length : -1;
  return pattern === name ? Infinity : -1;
}

/** Who owns each module and file: { owner: Map(name → block id), errors }. */
export function ownership(blocks, derived) {
  const errors = [];
  const owner = new Map();
  const names = [...derived.modules.map((m) => m.name), ...derived.files.map((f) => f.path)];
  const best = new Map();
  for (const b of blocks) {
    for (const [k, p] of (b.owns ?? []).entries()) {
      let matched = 0;
      for (const n of names) {
        if (p.includes('/') !== n.includes('/')) continue;
        const r = rank(p, n);
        if (r < 0) continue;
        matched += 1;
        const prev = best.get(n);
        if (!prev || r > prev.r) best.set(n, { r, block: b.id, pattern: p });
        else if (r === prev.r && prev.block !== b.id) errors.push(`${n} is owned by both ${prev.block} and ${b.id} (${prev.pattern}, ${p})`);
      }
      if (!matched) errors.push(`block ${b.id}: owns[${k}] ${p} matches nothing at ${derived.commit.slice(0, 7)}`);
    }
  }
  for (const [n, { block }] of best) owner.set(n, block);
  // A map of a library leaves nothing out: every module that declares
  // something belongs to a block. An import file (a module that declares
  // nothing) only groups modules.
  if (blocks.some((b) => b.owns)) {
    const loose = derived.modules.filter((m) => m.declarations > 0 && !owner.has(m.name)).map((m) => m.name);
    if (loose.length) errors.push(`no block owns ${loose.join(', ')}; every module that declares something belongs to a block`);
  }
  return { owner, errors };
}

/** The edges the source shows between blocks: [{ from, to, type: 'uses',
    shown: [why] }], one per ordered pair, each with the imports and calls
    that show it. Imports of an import file are not dependencies. */
export function derivedEdges(derived, owner) {
  const pairs = new Map();
  const add = (from, to, why) => {
    if (!from || !to || from === to) return;
    const key = `${from} ${to}`;
    if (!pairs.has(key)) pairs.set(key, { from, to, type: 'uses', shown: [] });
    pairs.get(key).shown.push(why);
  };
  for (const m of derived.modules) {
    if (m.declarations === 0) continue;
    for (const i of m.imports) add(owner.get(m.name), owner.get(i), `${m.name} imports ${i}`);
  }
  for (const f of derived.files) {
    for (const i of f.imports ?? []) add(owner.get(f.path), owner.get(i), `${f.path} imports ${i}`);
    for (const u of f.uses ?? []) add(owner.get(f.path), owner.get(u), `${f.path} calls ${u}`);
  }
  return [...pairs.values()];
}

/** A layer of the layering check, recomputed over the derived imports, as
    check evidence (verdict.mjs). */
export function layerEvidence(derived, name) {
  const layer = derived.layers.find((l) => l.name === name);
  if (!layer) throw new Error(`no layer ${JSON.stringify(name)} in ${derived.sources.layering}`);
  const { files, imports, offending } = checkLayer(layer, derived.modules);
  if (!files) throw new Error(`layer ${name} covers no module`);
  return {
    kind: 'check',
    ref: `layering: ${name}`,
    meets: offending.length === 0,
    source: `the imports of Assay at ${derived.commit.slice(0, 7)}`,
    of: 'Layer',
    formula: `every import of ${layer.paths.join(', ')} matches ${layer.allowed}, the rule ${derived.sources.layering} states`,
    rows: [{ set: name, value: `${imports} imports in ${files} files`, target: 'none outside the layer', meets: offending.length === 0, detail: offending.map((o) => `${o.module} imports ${o.import}`) }],
  };
}

/** Steps of the gates as test evidence: how each ended in the repository's
    CI run at the pin. A step that did not run is no evidence, and citing
    it is an error. */
export function gateEvidence(derived, step) {
  const s = derived.gates.ci.steps.find((x) => x.name === step);
  if (!s) throw new Error(`no gate step ${JSON.stringify(step)} in ${derived.sources.gates}`);
  if (s.conclusion !== 'success' && s.conclusion !== 'failure') throw new Error(`the gate step ${step} did not run at ${derived.commit.slice(0, 7)} (${s.conclusion}); it is no evidence`);
  return { kind: 'test', ref: `gate: ${step}`, step, passes: s.conclusion === 'success', repository: derived.repository, url: derived.gates.ci.url };
}

/** The failing steps at the pin, as gate evidence: rule 8 qualifies every
    verdict resting on the repository's theorems. */
export function failingGates(derived) {
  return derived.gates.ci.steps.filter((s) => s.conclusion === 'failure')
    .map((s) => ({ kind: 'gate', ref: s.name, passes: false, repository: derived.repository }));
}
