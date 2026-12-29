/* Assay's API table (docs/API_SURFACE.md): the status Assay itself gives
   each headline declaration. The status cross-check compares every chip on
   this site with it, so no page states a result more strongly than Assay.

   The table's rows are `| Declaration | Module | Status |` (one section heads
   the second column "File"). A Declaration
   cell lists backticked names, the later ones often relative to the first's
   namespace (`Assay.Kat.Hex.decode`, `encode`); backticks inside
   parentheses are commentary (a simulator's name, a formula), not
   declarations. A Module cell lists paths relative to Assay/ or to the
   section's folder (`Hex.lean` under the harness). The Status cell starts
   with one of the vocabulary's words, often followed by a qualifier
   ("Proved (worst case)"), and may say that a listed name "is a definition". */

/** The status categories of the table's vocabulary, as this site names them. */
export function statusCategory(text) {
  const t = text.trim();
  if (/^Proved under assumption\b/i.test(t)) return 'assumption';
  if (/^Proved\b/i.test(t)) return 'proved';
  if (/^Statement only\b/i.test(t)) return 'statement';
  if (/^Tested\b/i.test(t)) return 'tested';
  if (/^Interface\b/i.test(t)) return 'interface';
  if (/^Definitions?\b/i.test(t)) return 'definition';
  if (/^Data\b/i.test(t)) return 'data';
  return null;
}

/** Split a table row on pipes that are neither escaped nor inside a code
    span. (The table writes `|G|` unescaped inside code in a few rows; GitHub
    would split those cells, but the row's intent is plain, and the first,
    second-to-last and last cells are what is read.) */
function cells(line) {
  const out = [];
  let cur = '';
  let code = false;
  for (let i = 1; i < line.length; i += 1) {
    const c = line[i];
    if (c === '\\' && line[i + 1] === '|') { cur += '|'; i += 1; } else if (c === '`') { code = !code; cur += c; } else if (c === '|' && !code) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  return out;
}

/** Backticked names outside parentheses. */
export function namesOf(cell) {
  const names = [];
  let depth = 0;
  for (let i = 0; i < cell.length; i += 1) {
    const c = cell[i];
    if (c === '`') {
      const end = cell.indexOf('`', i + 1);
      if (end < 0) break;
      // `GIReducesToLinearCE F` lists a name applied to its arguments.
      if (depth === 0) names.push(cell.slice(i + 1, end).trim().split(/\s+/)[0]);
      i = end;
    } else if (c === '(') depth += 1;
    else if (c === ')') depth = Math.max(0, depth - 1);
  }
  // `foo_{a,b}` names foo_a and foo_b.
  return names.flatMap((n) => {
    const m = /^(.*)\{([^}]*)\}(.*)$/.exec(n);
    return m ? m[2].split(',').map((x) => `${m[1]}${x.trim()}${m[3]}`) : [n];
  }).filter((n) => /^[A-Za-z_][\w'.]*$/.test(n));
}

/** The table's rows: { names, modules, status, category, definitions, section }. */
export function parseApiSurface(markdown) {
  const rows = [];
  let section = '';
  let inTable = false;
  for (const line of markdown.split('\n')) {
    if (line.startsWith('## ')) { section = line.slice(3).trim(); inTable = false; continue; }
    if (/^\|\s*Declaration\s*\|\s*(?:Module|File)\s*\|\s*Status\s*\|/.test(line)) { inTable = true; continue; }
    if (!line.startsWith('|')) { inTable = false; continue; }
    if (!inTable || /^\|[\s|:-]+$/.test(line)) continue;
    const parts = cells(line);
    if (parts.length < 3) continue;
    const [decl, module, status] = [parts[0], parts[parts.length - 2], parts[parts.length - 1]];
    const definitions = [...status.matchAll(/`([^`]+)` (?:is|are) (?:a )?definitions?/g)].map((m) => m[1]);
    // "Proved by `X`": X proves the row's statement, so it is a proved name too.
    const provers = /^Proved by\b/.test(status) ? namesOf(status.replace(/\(via[^)]*\)/g, '')) : [];
    rows.push({
      names: namesOf(decl),
      provers,
      modules: [...module.matchAll(/`([^`]+\.lean)`/g)].map((m) => m[1]),
      status: status.replace(/\s+/g, ' '),
      category: statusCategory(status),
      definitions,
      section,
    });
  }
  return rows;
}

const nameMatches = (full, token) => full === token || full.endsWith(`.${token}`);
const moduleMatches = (path, token) => path === token || path === `Assay/${token}` || path.endsWith(`/${token}`);

/** The rows that list a fully qualified declaration in a module (Assay/…).
    A row's module is where its listed names live; a theorem the Status cell
    names as proving the row ("Proved by `X`") may live elsewhere, so it is
    matched by name alone. */
export function rowsFor(rows, declaration, module) {
  return rows.filter((r) => (r.names.some((n) => nameMatches(declaration, n)) && r.modules.some((m) => moduleMatches(module, m)))
    || r.provers.some((n) => nameMatches(declaration, n)));
}

/** The status the table gives a declaration listed in a row. */
export function categoryIn(row, declaration) {
  if (row.provers.some((n) => nameMatches(declaration, n))) return 'proved';
  return row.definitions.some((d) => nameMatches(declaration, d)) ? 'definition' : row.category;
}

/** Problems with one claim against the table, and the table's own status
    words for each declaration it lists. A claim's `supporting` names its
    declarations that are not headline results and so are not in the table. */
export function crossCheck(claim, rows) {
  const problems = [];
  const surface = {};
  let evidence = 0; // declarations the table gives exactly the chip's status
  for (const d of claim.declarations) {
    const found = rowsFor(rows, d, claim.module);
    const supporting = (claim.supporting ?? []).includes(d);
    if (found.length === 0) {
      if (!supporting) problems.push(`${d} is not in the API table (in ${claim.module}); cite a headline declaration, or list it under "supporting"`);
      continue;
    }
    if (supporting) problems.push(`${d} is in the API table; it is not "supporting"`);
    const categories = [...new Set(found.map((r) => categoryIn(r, d)))];
    const listedAsDefinition = (claim.definitions ?? []).includes(d);
    // A claim may cite the definitions its theorem is about; the table calls
    // them definitions, and the claim must say so (the page labels them).
    if (categories.includes('definition') && claim.status !== 'definition') {
      if (!listedAsDefinition) problems.push(`${d}: the table calls it a definition; list it under "definitions"`);
    } else if (listedAsDefinition) problems.push(`${d} is listed under "definitions", but the table says "${found.map((r) => r.status).join('" and "')}"`);
    else if (!categories.includes(claim.status)) {
      problems.push(`${d}: the chip says ${claim.status}, the table says "${found.map((r) => r.status).join('" and "')}"`);
    } else evidence += 1;
    surface[d] = found.map((r) => (categoryIn(r, d) === 'definition' && r.category !== 'definition' ? 'Definition' : r.status)).join('; ');
  }
  // Definitions and supporting names are exempt from the match, so the chip
  // must rest on at least one name the table gives that very status.
  if (evidence === 0 && problems.length === 0) {
    problems.push(`${claim.declarations.join(', ')}: no cited name has the status "${claim.status}" in the table; the chip needs one that does (a claim of definitions alone is a "definition")`);
  }
  return { problems, surface };
}
