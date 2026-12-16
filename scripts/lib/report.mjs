/* The author's feedback report (plan §1.3): what a scheme repository proves,
   under which assumptions, what it tests and what is missing, at one commit,
   as Markdown for the pull request's job summary. It never says a scheme is
   secure, and never calls a missing proof a failure. Pure; tested in
   scripts/test/report.test.mjs against a repository made from Assay's
   template. */

import { isDone } from './scheme-repo.mjs';

const STATUS_WORDS = {
  proved: 'Proved',
  assumption: 'Proved under assumption',
  statement: 'Statement only',
  tested: 'Tested',
  definition: 'Definition',
  interface: 'Interface',
  data: 'Data',
};

/* Text from the repository goes into a Markdown table cell or a code span:
   pipes and newlines would break the table, and backticks the span. In a
   cell, backslashes are escaped first, so a backslash in the text cannot
   cancel the escape of the pipe after it. Nothing here is HTML; GitHub
   renders the summary as Markdown. */
const cell = (s) => String(s ?? '').replace(/\r?\n/g, ' ').replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
const code = (s) => {
  const t = String(s ?? '').replace(/\r?\n/g, ' ');
  const ticks = '`'.repeat(Math.max(1, ...[...t.matchAll(/`+/g)].map((m) => m[0].length + 1)));
  return ticks.length > 1 ? `${ticks} ${t} ${ticks}` : `\`${t}\``;
};
/* A code span inside a table cell: GitHub's tables split on a pipe even
   inside a code span unless it is written \|, which the span then shows as
   a pipe. A backslash right before a pipe is escaped too, or it would
   cancel that escape (Lean writes set difference as \). Elsewhere a
   backslash in a span is literal and is left alone. */
const codeCell = (s) => code(s).replace(/\\(?=\|)|\|/g, (m) => `\\${m}`);
const short = (c) => String(c ?? '').slice(0, 7);
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/** The report for one snapshot (scripts/lib/scheme-repo.mjs deriveScheme).
    Optional: `assayToolchain` (Assay's lean-toolchain at the pin), `ci`
    ({ url, steps: [{ name, conclusion }] }, the gates' run at the commit),
    `checks` (recomputed checks: [{ label, ok, detail }]) and `drift`
    (scheme-repo.mjs drift against the previous snapshot). */
export function feedbackReport(d, { assayToolchain = null, toolchain = null, ci = null, checks = [], drift = null } = {}) {
  const out = [];
  const line = (s = '') => out.push(s);
  line(`# Feedback report: ${d.repository} at ${short(d.commit)}`);
  line();
  line(`Library ${d.libraries.map((l) => code(l.name)).join(', ') || '(none found)'} on Assay at ${d.assay ? code(short(d.assay.rev)) : '(no pin found)'}.`);
  line('This report lists what the repository proves and under which assumptions, what it tests, and what is missing. It does not say whether the scheme is secure: no problem is assumed hard, and a missing proof is reported as missing, not as a failure.');

  // Problems that need fixing before anything else is meaningful.
  const blocking = [...d.pinProblems];
  if (assayToolchain && toolchain && assayToolchain.trim() !== toolchain.trim()) blocking.push(`lean-toolchain is ${code(toolchain.trim())}, Assay's at the pin is ${code(assayToolchain.trim())}`);
  for (const s of d.surface) if (!s.found) blocking.push(`${code(s.listedAs)} is in docs/API_SURFACE.md but no single declaration of that name was found in ${s.modules.length ? s.modules.map((m) => code(m)).join(', ') : d.libraries.map((l) => l.roots.join(', ')).join(', ')}`);
  for (const name of d.unlistedHeadlines) blocking.push(`scripts/HeadlineStatements.lean freezes ${code(name)}, which docs/API_SURFACE.md does not list`);
  const failing = checks.filter((c) => !c.ok);
  for (const c of failing) blocking.push(`Recomputed check fails: ${c.label}${c.detail ? `: ${c.detail}` : ''}`);
  if (ci) for (const s of ci.steps.filter((x) => x.conclusion === 'failure')) blocking.push(`Gate failed at this commit: ${s.name}`);
  line();
  line('## To fix');
  line();
  if (blocking.length === 0) line('Nothing: the pins agree, every listed declaration exists, and no gate or recomputed check fails.');
  for (const b of blocking) line(`- ${b}`);

  // The contract, as the author states it.
  line();
  line('## The scheme contract');
  line();
  const done = d.plan.contract.filter((c) => isDone(c.status));
  line(`As docs/PLAN.md states it: ${done.length} of ${d.plan.contract.length} items done (Assay \`docs/DEVELOPMENT.md\` §4.5; items 1–5, 10 and 11 make a checked reference, items 6–9 a verified one).`);
  line();
  line('| # | Item | Status |');
  line('|---|------|--------|');
  for (const c of d.plan.contract) line(`| ${c.n} | ${cell(c.item)} | ${isDone(c.status) ? 'done' : c.status ? cell(c.status) : 'open'} |`);
  const emptyTarget = Object.entries(d.plan.target).filter(([, v]) => !v).map(([k]) => k);
  if (emptyTarget.length) {
    line();
    line(`The target table leaves ${emptyTarget.map((k) => `“${cell(k)}”`).join(', ')} empty.`);
  }

  // Headline declarations.
  line();
  line('## Headline declarations');
  line();
  const results = d.surface.filter((s) => ['proved', 'assumption', 'statement', 'tested'].includes(s.category));
  if (d.surface.length === 0) line('docs/API_SURFACE.md lists no declarations.');
  else {
    line('| Declaration | Status (docs/API_SURFACE.md) | Named hypotheses | In the headline freeze |');
    line('|---|---|---|---|');
    for (const s of d.surface) {
      const hyp = s.category === 'assumption' ? (s.hypotheses.length ? s.hypotheses.map((h) => codeCell(`${h.name} : ${h.type}`)).join('<br>') : 'none found in the statement') : '';
      const frozen = ['proved', 'assumption'].includes(s.category) ? (s.frozen ? 'yes' : 'no') : '';
      line(`| ${codeCell(s.name)} | ${cell(s.status)} | ${hyp} | ${frozen} |`);
    }
    line();
    line('Named hypotheses are the explicit binders of the statement whose names start with `h`, read from the source text; a hypothesis inside a definition is not seen. A security statement reads as security only under its hypotheses.');
  }
  const unfrozen = d.surface.filter((s) => ['proved', 'assumption'].includes(s.category) && s.found && !s.frozen);
  if (unfrozen.length) {
    line();
    line(`Not in scripts/HeadlineStatements.lean: ${unfrozen.map((s) => code(s.name)).join(', ')}. A headline theorem belongs in the freeze, so a change to what it claims is reviewed.`);
  }

  // What is missing.
  line();
  line('## Missing evidence');
  line();
  const statementOnly = d.surface.filter((s) => s.category === 'statement');
  const testedOnly = d.surface.filter((s) => s.category === 'tested');
  const missing = [];
  if (!results.some((s) => s.category === 'proved' || s.category === 'assumption')) missing.push('No proved headline theorem yet.');
  if (statementOnly.length) missing.push(`Statement only, never cited as a result: ${statementOnly.map((s) => code(s.name)).join(', ')}.`);
  if (testedOnly.length) missing.push(`Tested only, with no bridge theorem: ${testedOnly.map((s) => code(s.name)).join(', ')}.`);
  if (!d.paramSets.found) missing.push('No `allParamSets` list of parameter sets was found.');
  else if (d.paramSets.sets.length === 0) missing.push('No parameter sets yet (`allParamSets` is empty).');
  if (d.gates && !d.gates.differentialCommand) missing.push('No `differential-command` in the gates workflow, so no differential tests against the reference run (contract item 11).');
  if (missing.length === 0) line('Nothing listed: every headline declaration is proved or proved under assumption.');
  for (const m of missing) line(`- ${m}`);

  // Parameter sets, as data.
  if (d.paramSets.sets.length) {
    line();
    line('## Parameter sets');
    line();
    const keys = [...new Set(d.paramSets.sets.flatMap((s) => Object.keys(s)))];
    line(`| ${keys.map(cell).join(' | ')} |`);
    line(`|${keys.map(() => '---').join('|')}|`);
    for (const s of d.paramSets.sets) line(`| ${keys.map((k) => cell(s[k] ?? '')).join(' | ')} |`);
    if (d.paramSets.unread) line(`\n${plural(d.paramSets.unread, 'record')} could not be read as data.`);
  }

  if (checks.length) {
    line();
    line('## Recomputed checks');
    line();
    for (const c of checks) line(`- ${c.ok ? 'Passes' : '**Fails**'}: ${c.label}${c.detail ? ` (${c.detail})` : ''}`);
  }

  line();
  line('## Gates at this commit');
  line();
  if (!ci) line('No run of the gates was found for this commit, so none is reported. A gate is reported only from a completed run.');
  else {
    line(`From [the run of the gates](${ci.url}):`);
    line();
    for (const s of ci.steps) line(`- ${cell(s.name)}: ${cell(s.conclusion)}`);
  }

  if (drift) {
    line();
    line(`## Changes since ${short(drift.from)}`);
    line();
    const items = [];
    if (drift.assay) items.push(`Assay's pin moved from ${code(short(drift.assay.from))} to ${code(short(drift.assay.to))}.`);
    for (const r of drift.removed) items.push(`${code(r.name)} (${cell(r.from)}) is ${r.still}.`);
    for (const w of drift.weakened) items.push(`${code(w.name)} weakened from ${cell(w.from)} to ${cell(w.to)}.`);
    for (const c of drift.changed) items.push(`The statement of ${code(c.name)} changed: ${code(c.from)} → ${code(c.to)}.`);
    if (items.length === 0) line('No declaration the table listed was removed or weakened, and no statement changed.');
    for (const i of items) line(`- ${i}`);
  }
  return `${out.join('\n')}\n`;
}

export { STATUS_WORDS };
