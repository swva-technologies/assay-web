/* Reading Lean source well enough to find where a declaration is written:
   comments blanked (line structure kept), namespaces tracked. Used by
   scripts/ground.mjs; tested in scripts/test/lean.test.mjs. */

/** Lean source with comments blanked, line structure kept. */
export function stripLeanComments(src) {
  let out = '';
  let depth = 0;
  for (let i = 0; i < src.length; i += 1) {
    if (depth === 0 && src.startsWith('--', i)) {
      while (i < src.length && src[i] !== '\n') i += 1;
      out += '\n';
      continue;
    }
    if (src.startsWith('/-', i)) { depth += 1; i += 1; out += '  '; continue; }
    if (depth > 0 && src.startsWith('-/', i)) { depth -= 1; i += 1; out += '  '; continue; }
    out += depth > 0 && src[i] !== '\n' ? ' ' : src[i];
  }
  return out;
}

/** Every declaration of a Lean file, by full name, with its line. Namespaces
    are tracked (`namespace A.B` … `end A.B`, sections in between), so a name
    is matched in full: two `card` lemmas in sibling namespaces are two names. */
export function declarations(src) {
  const code = stripLeanComments(src).split('\n');
  const stack = []; // entries: { kind: 'namespace' | 'section', parts: [...] }
  const found = new Map();
  const decl = /^\s*(?:@\[[^\]]*\]\s*)?(?:(?:private|protected|noncomputable|partial|unsafe|nonrec)\s+)*(?:theorem|lemma|def|abbrev|structure|class|inductive|instance|opaque|axiom)\s+([\w.'\u00C0-\uFFFF]+)/;
  code.forEach((line, i) => {
    let m = /^\s*namespace\s+([\w.']+)/.exec(line);
    if (m) { stack.push({ kind: 'namespace', parts: m[1].split('.') }); return; }
    m = /^\s*(?:noncomputable\s+)?section(?:\s+([\w.']+))?\s*$/.exec(line);
    if (m) { stack.push({ kind: 'section', parts: [] }); return; }
    m = /^\s*end(?:\s+([\w.']+))?\s*$/.exec(line);
    if (m) { stack.pop(); return; }
    m = decl.exec(line);
    if (m) {
      const full = [...stack.flatMap((e) => e.parts), m[1]].join('.');
      if (!found.has(full)) found.set(full, i + 1);
    }
  });
  return found;
}

/** The line declaring the fully qualified `name`, or 0. */
export function declarationLine(src, name) {
  return declarations(src).get(name) ?? 0;
}

/** The statement of a declaration, whitespace-normalized: its text from the
    declaring line up to the `:=` (or `where`, or a `|` case) that starts its
    body, comments removed. Empty when the name is not declared. Used to
    report statements that changed between two commits; it is not a parser,
    and a report, not a gate, rests on it. */
export function declarationStatement(src, name) {
  const line = declarationLine(src, name);
  if (!line) return '';
  const code = stripLeanComments(src).split('\n');
  const next = /^\s*(?:@\[|(?:private|protected|noncomputable|partial|unsafe|nonrec)\s|(?:theorem|lemma|def|abbrev|structure|class|inductive|instance|opaque|axiom|namespace|section|end|open|variable)\b)/;
  const lines = [];
  for (let i = line - 1; i < code.length; i += 1) {
    if (i > line - 1 && next.test(code[i])) break;
    lines.push(code[i]);
    const text = lines.join('\n');
    const body = /:=|\bwhere\b|^\s*\|/m.exec(text);
    if (body) return text.slice(0, body.index).replace(/\s+/g, ' ').trim();
  }
  return lines.join(' ').replace(/\s+/g, ' ').trim();
}
