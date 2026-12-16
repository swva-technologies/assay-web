/* A first overlay from a scheme repository's snapshot (plan §7): the
   machine proposes and a person decides. One block per part of the library
   (the namespace below its root), owning that part's modules; outline
   status everywhere; a parameter table when the repository's records can be
   read; and, in the notes beside it, the goals the API table suggests for
   each block, with their statuses, for the author to state in words and
   cite. Nothing here says what a block achieves: that is the verdict's,
   once goals cite evidence. */

import { BUDGETS, BLOCK_KINDS, STATUS_WORDS, MAP_SCHEMA_ID, TO_WRITE, reservedId, inReservedNamespace } from './map.mjs';
import { SUBMISSION_SCHEMA_ID } from './submission.mjs';

const LANES = {
  data: 'Data',
  algorithm: 'Algorithms',
  primitive: 'Primitives',
  construction: 'Constructions',
  problem: 'Hard problems',
  property: 'Properties',
};

/** A guess at a part's kind from its name; the notes ask the author to check it. */
function kindOf(segment) {
  if (/param|constant|encod|format|size/i.test(segment)) return 'data';
  if (/keygen|key|sign|verif|expand|sample|commit|respon|challenge/i.test(segment)) return 'algorithm';
  if (/hash|prg|prf|xof|shake|aes|keccak|field|tree/i.test(segment)) return 'primitive';
  if (/problem|hard|equivalence|decod|syndrome/i.test(segment)) return 'problem';
  if (/secur|sound|zk|unforge|correct/i.test(segment)) return 'property';
  return 'construction';
}

const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase().replace(/^-+|-+$/g, '');
const words = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ');

/** `text` cut at a word to `budget` characters, or null when it says a
    status (the verdict's to give) or is empty. */
function fit(text, budget) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!t || STATUS_WORDS.test(t)) return null;
  const first = /^(.+?[.!?])(\s|$)/.exec(t)?.[1] ?? t;
  if (first.length <= budget) return first;
  const cut = first.slice(0, budget - 1).replace(/\s+\S*$/, '');
  return cut.length > budget / 2 ? `${cut}…` : null;
}

/** { map, submission, notes } for `snapshot` (scheme-derived@1). */
export function draftMap(snapshot, { id, contact, title, specification }) {
  for (const k of ['title', 'version', 'date', 'url']) if (!specification?.[k]) throw new Error(`the specification's ${k} is required`);
  if (!title) throw new Error('the scheme\'s title is required');
  const placeholders = [];
  const todo = (field, what) => { placeholders.push(field); return `${TO_WRITE} ${what}`; };
  const roots = snapshot.libraries.flatMap((l) => l.roots);
  const rootOf = (name) => roots.find((r) => name === r || name.startsWith(`${r}.`));
  // The part a module belongs to: the first segment below its root (the
  // root module itself is a part of its own when it declares something).
  const parts = new Map();
  for (const m of snapshot.modules) {
    const root = rootOf(m.name);
    if (!root || m.declarations.length === 0) continue;
    const rest = m.name.slice(root.length + 1);
    const segment = rest ? rest.split('.')[0] : root;
    const prefix = rest ? `${root}.${segment}` : root;
    if (!parts.has(prefix)) parts.set(prefix, { segment, prefix, modules: [] });
    parts.get(prefix).modules.push(m);
  }
  const used = new Set();
  const blocks = [...parts.values()].map((p, i) => {
    // An id from the part's name, unless that is taken or the page's own:
    // then the base with a counter that grows until the id is free.
    let base = kebab(p.segment) || 'part';
    // A base in a namespace the page makes ids in stays there whatever the
    // counter, so it moves out first.
    if (!/^[a-z]/.test(base) || inReservedNamespace(base)) base = `part-${base}`;
    base = base.slice(0, 34).replace(/-+$/, '');
    let bid = base;
    for (let n = 2; used.has(bid) || reservedId(bid); n += 1) bid = `${base}-${n}`;
    used.add(bid);
    const head = p.modules.find((m) => m.name === p.prefix) ?? p.modules[0];
    const owns = [];
    if (p.modules.some((m) => m.name === p.prefix)) owns.push(p.prefix);
    if (p.modules.some((m) => m.name !== p.prefix)) owns.push(`${p.prefix}.*`);
    const kind = kindOf(p.segment);
    const t = fit(head.title, BUDGETS.blockTitle) ?? fit(words(p.segment), BUDGETS.blockTitle) ?? bid;
    return {
      id: bid,
      title: t.replace(/[.!?]$/, ''),
      kind,
      lane: kind,
      order: i + 1,
      status: 'outline',
      purpose: fit(head.summary, BUDGETS.purpose) ?? todo(`blocks.${bid}.purpose`, 'what this part is for, in one line.'),
      owns,
      modules: p.modules,
    };
  });
  const lanes = Object.keys(LANES).filter((k) => blocks.some((b) => b.lane === k)).map((k) => ({ id: k, title: LANES[k] }));
  const rootModule = snapshot.modules.find((m) => roots.includes(m.name));

  const sets = snapshot.paramSets?.sets ?? [];
  const keys = [...new Set(sets.flatMap((s) => Object.keys(s)))].filter((k) => /^[a-z][A-Za-z0-9]*$/.test(k));
  const paramPath = snapshot.modules.find((m) => /\/Parameters\.lean$/.test(m.path))?.path;
  const parameters = sets.length && keys.includes('name') ? {
    caption: `Read from \`${paramPath}\` at ${snapshot.commit.slice(0, 7)}. ${todo('parameters.caption', 'the table of the specification each row must equal.')}`,
    columns: ['name', ...keys.filter((k) => k !== 'name')].map((k) => ({ key: k, label: k === 'name' ? 'Parameter set' : words(k).toLowerCase() })),
    rows: sets.map((s) => Object.fromEntries(['name', ...keys.filter((k) => k !== 'name')].map((k) => [k, s[k] ?? '']))),
  } : undefined;

  const map = {
    schema: MAP_SCHEMA_ID,
    id,
    title,
    subject: 'scheme',
    family: todo('family', 'the kind of scheme, such as a code-based signature.'),
    summary: fit(rootModule?.summary, BUDGETS.summary) ?? todo('summary', 'what the scheme does, in one line.'),
    standardisation: todo('standardisation', 'where the scheme stands in NIST’s process, with a date.'),
    contentStatus: 'outline',
    specification: { title: specification.title, version: specification.version, date: specification.date, url: specification.url },
    provenance: { author: contact },
    derived: id,
    lanes,
    blocks: blocks.map(({ modules, ...b }) => b),
    ...(parameters ? { parameters } : {}),
  };
  const submission = { schema: SUBMISSION_SCHEMA_ID, id, repository: snapshot.repository, commit: snapshot.commit, contact };
  return { map, submission, notes: notes(snapshot, blocks, placeholders) };
}

function notes(snapshot, blocks, placeholders) {
  const owned = (path) => blocks.find((b) => b.modules.some((m) => m.path === path));
  const out = [
    `# Draft map of ${snapshot.repository} at ${snapshot.commit.slice(0, 7)}`,
    '',
    'The machine proposes and you decide. Before you open the pull request:',
    '',
    `1. Replace every text that starts with “${TO_WRITE}” (${placeholders.length ? placeholders.map((p) => `\`${p}\``).join(', ') : 'none left'}).`,
    '2. Regroup the blocks into the scheme’s building blocks, as its specification draws them; each block owns its modules (`owns`). Check each block’s kind, which was guessed from its name.',
    '3. Write each block’s purpose in your own words, and for a written block its plain and precise layers, with the specification sections they follow (`specRef`).',
    '4. State each block’s goals. The proposals below come from your API table; a goal is a property in words, never a status, and cites its evidence. The verdict comes from the evidence, not from the text.',
    '5. Run `node scripts/build.mjs`. It refuses the map while any text still starts with “To write:”, and lists each one; when none is left, read the page under `schemes/`.',
    '',
    '## Blocks and the goals your API table suggests',
    '',
  ];
  for (const b of blocks) {
    out.push(`### ${b.title} (\`${b.id}\`, ${BLOCK_KINDS[b.kind].toLowerCase()})`, '', `Owns ${b.owns.map((p) => `\`${p}\``).join(', ')}: ${b.modules.map((m) => `\`${m.name}\` (${m.declarations.length})`).join(', ')}.`, '');
    const rows = snapshot.surface.filter((s) => s.found && owned(s.found.module) === b && !['definition', 'data'].includes(s.category));
    if (!rows.length) out.push('No theorem of the API table is declared here.', '');
    for (const s of rows) out.push(`- \`${s.found.name}\`: ${s.status}${s.frozen ? ', a frozen headline' : ''}.${s.hypotheses.length ? ` Under ${s.hypotheses.map((h) => `\`${h}\``).join(', ')}.` : ''}${s.statement ? `\n  \`${s.statement.replace(/`/g, "'").replace(/\s+/g, ' ').slice(0, 300)}\`` : ''}`);
    if (rows.length) out.push('');
  }
  const loose = snapshot.surface.filter((s) => !s.found);
  if (loose.length) out.push('## Listed in the API table, not found', '', ...loose.map((s) => `- \`${s.listedAs}\` (${s.status})`), '');
  return `${out.join('\n')}\n`;
}
