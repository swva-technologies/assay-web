/* The verdict model (docs/planning/PLAN_2026-12_ASSAY_WEB.md §3): from the
   evidence a goal cites to what that evidence establishes, in Assay's own
   vocabulary. Pure functions, no I/O; scripts/test/verdict.test.mjs runs them
   on every combination of evidence.

   Evidence items (the join, scripts/lib/map.mjs, builds them):

     { kind: 'theorem', ref, status, surface, assumption?, repository?, excluded? }
         a cited claim; `status` is the claim's category (STATUSES in
         schema.mjs), `surface` the table's own words per declaration
     { kind: 'check', ref, meets, rows }
         a computation this site runs over published parameters
     { kind: 'test', ref, passes, repository? }
         a test the gates run, with its result at the pin
     { kind: 'gate', ref, passes, repository }
         one of the gates at the pin
     { kind: 'refutation', ref, text, url }
         a published refutation: a proved negation, or a disclosed finding

   The rules never turn the absence of a proof into a failure: a goal
   nothing establishes is "No evidence". Only a failing check, a failing test
   the goal cites, or a published refutation makes it "Fails". */

export const VERDICTS = {
  fails: 'Fails',
  proved: 'Proved',
  assumption: 'Proved under assumption',
  checked: 'Checked: meets',
  tested: 'Tested',
  stated: 'Stated, not proved',
  none: 'No evidence',
};

/** The same, as a count reads in a summary ("2 proved, 1 checked"). */
export const SUMMARY_WORDS = {
  fails: 'fails',
  proved: 'proved',
  assumption: 'proved under assumption',
  checked: 'checked',
  tested: 'tested',
  stated: 'stated, not proved',
  none: 'no evidence',
};

/** The verdicts, strongest claim first, in the order a summary lists them. */
export const VERDICT_ORDER = ['fails', 'proved', 'assumption', 'checked', 'tested', 'stated', 'none'];

/* Theorem statuses that describe what something is, not what it achieves:
   a definition, an interface or data can be context for a goal, never its
   evidence. */
export const CONTEXT_STATUSES = new Set(['definition', 'interface', 'data']);

const KINDS = new Set(['theorem', 'check', 'test', 'gate', 'refutation']);

/** The table's words for an item, all declarations, in order. */
function words(item) {
  return [...new Set(Object.values(item.surface ?? {}))];
}

/** The qualifiers a verdict keeps: every status text of the items it rests
    on that says more than the bare status. */
function qualifiersOf(items, bare = 'Proved') {
  return [...new Set(items.flatMap(words))].filter((t) => t.trim() !== bare);
}

/** What a goal's evidence establishes:
      { verdict, label, basis, qualifiers, assumptions, open, warnings }
    `basis` is the evidence the verdict rests on; `open`, the cited evidence
    weaker than the verdict (what remains open); `warnings`, what qualifies
    every verdict on a repository (a failing gate) or evidence set aside. */
export function goalVerdict(evidence) {
  for (const e of evidence) {
    if (!e || !KINDS.has(e.kind)) throw new Error(`unknown evidence kind ${JSON.stringify(e?.kind)}`);
    // An item whose result is not a boolean was never computed; it must not
    // read as a failure.
    if (e.kind === 'check' && typeof e.meets !== 'boolean') throw new Error(`${e.ref}: a check carries its result (meets)`);
    if ((e.kind === 'test' || e.kind === 'gate') && typeof e.passes !== 'boolean') throw new Error(`${e.ref}: a ${e.kind} carries its result (passes)`);
    if (e.kind === 'theorem' && e.status === 'assumption' && !(typeof e.assumption === 'string' && e.assumption.trim())) {
      throw new Error(`${e.ref}: a result proved under assumption must name its assumption`);
    }
  }
  const warnings = [];
  // Rule 8: a failing gate qualifies every verdict that rests on that
  // repository's theorems; a theorem whose build failed, or that depends on
  // sorryAx, is not evidence at all.
  const failingGates = evidence.filter((e) => e.kind === 'gate' && !e.passes);
  const usable = evidence.filter((e) => {
    if (e.kind === 'theorem' && e.excluded) { warnings.push(`${e.ref} is not evidence: ${e.excluded}`); return false; }
    return e.kind !== 'gate';
  });
  const theorems = usable.filter((e) => e.kind === 'theorem' && !CONTEXT_STATUSES.has(e.status));
  for (const g of failingGates) {
    if (theorems.some((t) => t.repository === g.repository)) warnings.push(`the gate ${g.ref} fails at the pinned commit of ${g.repository}`);
  }

  const result = (verdict, basis) => {
    const rank = (e) => VERDICT_ORDER.indexOf(itemVerdict(e));
    const at = VERDICT_ORDER.indexOf(verdict);
    return {
      verdict,
      label: VERDICTS[verdict],
      basis,
      // Every basis item's own words, whatever order the goal cites them in.
      qualifiers: verdict === 'proved' ? qualifiersOf(basis) : verdict === 'assumption' ? qualifiersOf(basis, 'Proved under assumption') : [],
      assumptions: verdict === 'assumption' ? [...new Set(basis.map((e) => e.assumption.trim()))] : [],
      open: usable.filter((e) => !basis.includes(e) && itemVerdict(e) !== null && rank(e) > at),
      warnings,
    };
  };

  // Rule 1: a refutation, a failing recomputed check or a failing cited test.
  const failing = usable.filter((e) => e.kind === 'refutation' || (e.kind === 'check' && !e.meets) || (e.kind === 'test' && !e.passes));
  if (failing.length) return result('fails', failing);
  // Rules 2 to 7, strongest first.
  for (const verdict of ['proved', 'assumption', 'checked', 'tested', 'stated']) {
    const basis = usable.filter((e) => itemVerdict(e) === verdict);
    if (basis.length) return result(verdict, basis);
  }
  return result('none', []);
}

/** The verdict one item would give on its own; null for context. */
export function itemVerdict(e) {
  switch (e.kind) {
    case 'refutation': return 'fails';
    case 'check': return e.meets ? 'checked' : 'fails';
    case 'test': return e.passes ? 'tested' : 'fails';
    case 'theorem':
      if (e.status === 'proved') return 'proved';
      if (e.status === 'assumption') return 'assumption';
      if (e.status === 'tested') return 'tested';
      if (e.status === 'statement') return 'stated';
      return null;
    default: return null;
  }
}

/** A block's goals summarised as counts by verdict, strongest first:
    [{ verdict, label, count }]. A block never gets a single overall mark. */
export function blockSummary(verdicts) {
  return VERDICT_ORDER
    .map((v) => ({ verdict: v, label: VERDICTS[v], count: verdicts.filter((x) => x.verdict === v).length }))
    .filter((x) => x.count > 0);
}

/** The summary in words: "2 proved, 1 tested, 1 no evidence". */
export function summaryText(summary) {
  if (!summary.length) return 'no goals stated';
  return summary.map((s) => `${s.count} ${SUMMARY_WORDS[s.verdict]}`).join(', ');
}
