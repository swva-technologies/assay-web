import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { deriveScheme, parseLakefile, parsePlan, parseHeadlines, hypotheses, parseParamSets, drift, isDone, gatesInputs, yamlScalar } from '../lib/scheme-repo.mjs';
import { feedbackReport } from '../lib/report.mjs';

/* The scheme ingest and the author's feedback report, on a repository made by
   Assay's scripts/new_scheme_repo.sh (scripts/test/fixtures/), and on copies
   of it with a theorem, table rows or pins added in memory. */

const FIXTURE = new URL('./fixtures/assay-example/', import.meta.url).pathname;
const PIN = 'c7177970860fec49499cc9cbac7764fad8b4331d';
const REPO = 'example/assay-example';
const C1 = '1'.repeat(40);
const C2 = '2'.repeat(40);

async function tree(dir, base = dir, out = new Map()) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await tree(p, base, out);
    else out.set(relative(base, p).split('\\').join('/'), await readFile(p, 'utf8'));
  }
  return out;
}
const fixture = await tree(FIXTURE);
const derive = (files, commit = C1) => deriveScheme({ repository: REPO, commit, files });
const withFiles = (changes) => {
  const f = new Map(fixture);
  for (const [k, v] of Object.entries(changes)) if (v === null) f.delete(k); else f.set(k, v);
  return f;
};

const SECURITY = `module

public import Example.Parameters

/-!
# Security

The signature's bound.
-/

@[expose] public section

namespace Example

/-- Forgery is bounded by key recovery. -/
theorem euf_cma_bound (p : ParamSet) (hHard : KeyRecoveryHard p (ε := 1)) (hq₁ hq₂ : q ≤ 10) [Fintype G] :
    advantage p ≤ ε + q * 2 := by
  sorry

/-- Honest signatures verify. -/
theorem sign_verify (p : ParamSet) : verify p (sign p) = true := by
  rfl

/-- Not yet proved. -/
def ForgeryBound (p : ParamSet) : Prop := True

/-- The executable signer. -/
def signBytes (p : ParamSet) : ByteArray := ByteArray.empty

end Example
`;
const SURFACE = (extra) => `${fixture.get('docs/API_SURFACE.md').trimEnd()}\n${extra}\n`;
const ROWS = [
  '| `Example.euf_cma_bound` | `Example/Security.lean` | Proved under assumption (key recovery is hard) |',
  '| `Example.sign_verify` | `Example/Security.lean` | Proved |',
  '| `Example.ForgeryBound` | `Example/Security.lean` | Statement only |',
  '| `Example.signBytes` | `Example/Security.lean` | Tested |',
].join('\n');

test('the fixture is what new_scheme_repo.sh makes: Example on Assay at the pin', () => {
  const d = derive(fixture);
  assert.equal(d.package, 'assayExample');
  assert.deepEqual(d.assay, { url: 'https://github.com/swva-technologies/assay', rev: PIN });
  assert.deepEqual(d.libraries, [{ name: 'Example', roots: ['Example'] }]);
  assert.deepEqual(d.pinProblems, []);
  assert.deepEqual(d.modules.map((m) => m.name), ['Example', 'Example.Parameters']);
  assert.deepEqual(d.surface.map((s) => [s.name, s.category, Boolean(s.found)]), [['Example.ParamSet', 'data', true], ['Example.allParamSets', 'data', true]]);
  assert.equal(d.plan.contract.length, 11);
  assert.deepEqual(d.plan.contract.filter((c) => isDone(c.status)).map((c) => c.n), [2, 10]);
  assert.deepEqual(d.paramSets, { sets: [], unread: 0, found: true });
  assert.deepEqual(d.gates, { roots: 'Example', testCommand: './scripts/fetch_kat.sh && lake build kat && lake exe kat', differentialCommand: '' });
});

test('the committed report is the one the fixture gives, offline', async () => {
  const expected = await readFile(new URL('./fixtures/assay-example.report.md', import.meta.url), 'utf8');
  const out = execFileSync('node', ['scripts/ingest-scheme.mjs', '--dir', FIXTURE, '--repository', REPO], { cwd: new URL('../..', import.meta.url).pathname, encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '' } });
  assert.equal(out, expected);
  assert.equal(feedbackReport(derive(fixture, '0'.repeat(40))), expected);
});

test('the report never says secure, and a missing proof is missing, not failing', () => {
  const r = feedbackReport(derive(fixture));
  assert.ok(!/\bis secure\b|\bFails\b|\bfailed\b/.test(r.replace('does not say whether the scheme is secure', '')));
  assert.match(r, /No proved headline theorem yet\./);
  assert.match(r, /Nothing: the pins agree/);
});

test('pins that disagree are the first thing to fix', () => {
  const manifest = JSON.parse(fixture.get('lake-manifest.json'));
  manifest.packages.find((p) => p.name === 'assay').rev = C2;
  const workflow = fixture.get('.github/workflows/lean4-build.yml').replace(`@${PIN}`, `@${C2}`);
  const d = derive(withFiles({ 'lake-manifest.json': JSON.stringify(manifest), '.github/workflows/lean4-build.yml': workflow }));
  assert.deepEqual(d.pinProblems, [
    'lake-manifest.json locks Assay at 2222222, lakefile.lean pins c717797',
    '.github/workflows/lean4-build.yml runs the gates at 2222222, lakefile.lean pins Assay at c717797',
  ]);
  const r = feedbackReport(d, { toolchain: 'leanprover/lean4:v4.0.0', assayToolchain: 'leanprover/lean4:v4.36.0' });
  assert.match(r, /## To fix\n\n- lake-manifest.json locks Assay/);
  assert.match(r, /lean-toolchain is `leanprover\/lean4:v4.0.0`, Assay's at the pin is `leanprover\/lean4:v4.36.0`/);
  const other = derive(withFiles({ 'lakefile.lean': fixture.get('lakefile.lean').replace('swva-technologies/assay', 'someone/assay-fork').replace(PIN, 'main') }));
  assert.ok(other.pinProblems.some((p) => p.includes('not a full commit hash')));
  assert.ok(other.pinProblems.some((p) => p.includes('someone/assay-fork')));
});

test('headline declarations: statuses, named hypotheses, the freeze, and what is missing', () => {
  const files = withFiles({ 'Example/Security.lean': SECURITY, 'docs/API_SURFACE.md': SURFACE(ROWS) });
  const d = derive(files);
  const byName = Object.fromEntries(d.surface.map((s) => [s.name, s]));
  assert.equal(byName['Example.euf_cma_bound'].category, 'assumption');
  assert.deepEqual(byName['Example.euf_cma_bound'].hypotheses, [
    { name: 'hHard', type: 'KeyRecoveryHard p (ε := 1)' },
    { name: 'hq₁', type: 'q ≤ 10' },
    { name: 'hq₂', type: 'q ≤ 10' },
  ]);
  assert.equal(byName['Example.sign_verify'].frozen, false);
  let r = feedbackReport(d);
  assert.match(r, /Not in scripts\/HeadlineStatements.lean: `Example.euf_cma_bound`, `Example.sign_verify`/);
  assert.match(r, /Statement only, never cited as a result: `Example.ForgeryBound`\./);
  assert.match(r, /Tested only, with no bridge theorem: `Example.signBytes`\./);
  assert.ok(!r.includes('No proved headline theorem yet.'));
  // A row's table cell keeps its pipes escaped, so the table stays a table.
  assert.match(r, /\| `Example.euf_cma_bound` \| Proved under assumption \(key recovery is hard\) \| `hHard : KeyRecoveryHard p \(ε := 1\)`<br>/);

  const frozen = withFiles({ 'Example/Security.lean': SECURITY, 'docs/API_SURFACE.md': SURFACE(ROWS),
    'scripts/HeadlineStatements.lean': `${fixture.get('scripts/HeadlineStatements.lean')}\nexample (p : Example.ParamSet) : Example.verify p (Example.sign p) = true :=\n  Example.sign_verify p\n` });
  const f = derive(frozen);
  assert.equal(f.surface.find((s) => s.name === 'Example.sign_verify').frozen, true);
  r = feedbackReport(f);
  assert.match(r, /Not in scripts\/HeadlineStatements.lean: `Example.euf_cma_bound`\./);
});

test('a listed declaration that does not exist, and a frozen one the table omits, are to fix', () => {
  const d = derive(withFiles({
    'docs/API_SURFACE.md': SURFACE('| `Example.vanished` | `Example/Security.lean` | Proved |'),
    'scripts/HeadlineStatements.lean': `${fixture.get('scripts/HeadlineStatements.lean')}\nexample : True := by exact Example.unlisted\n`,
  }));
  const r = feedbackReport(d);
  assert.match(r, /- `Example.vanished` is in docs\/API_SURFACE.md but no single declaration of that name was found in `Example\/Security.lean`/);
  assert.match(r, /- scripts\/HeadlineStatements.lean freezes `Example.unlisted`, which docs\/API_SURFACE.md does not list/);
});

test('gates and recomputed checks: a failure is reported only from a run or a check', () => {
  const d = derive(fixture);
  const ci = { url: 'https://github.com/example/assay-example/actions/runs/1/job/2', steps: [{ name: 'No sorry', conclusion: 'success' }, { name: 'Axiom audit', conclusion: 'failure' }] };
  const r = feedbackReport(d, { ci, checks: [{ label: 'challenge space of SET-1 against 128 bits', ok: false, detail: '2^120.5' }] });
  assert.match(r, /- Gate failed at this commit: Axiom audit/);
  assert.match(r, /- Recomputed check fails: challenge space of SET-1 against 128 bits: 2\^120.5/);
  assert.match(r, /From \[the run of the gates\]\(https:\/\/github.com\/example\/assay-example\/actions\/runs\/1\/job\/2\)/);
});

test('drift: the pin, a removed declaration, a weakened status, a changed statement', () => {
  const before = derive(withFiles({ 'Example/Security.lean': SECURITY, 'docs/API_SURFACE.md': SURFACE(ROWS) }), C1);
  const changedSecurity = SECURITY
    .replace(/\/-- Honest signatures verify. -\/\ntheorem sign_verify[\s\S]*?rfl\n/, '')
    .replace('advantage p ≤ ε + q * 2', 'advantage p ≤ ε + q * 4');
  const rows = ROWS.replace('| `Example.euf_cma_bound` | `Example/Security.lean` | Proved under assumption (key recovery is hard) |', '| `Example.euf_cma_bound` | `Example/Security.lean` | Statement only |')
    .replace('| `Example.sign_verify` | `Example/Security.lean` | Proved |\n', '');
  const after = derive(withFiles({
    'Example/Security.lean': changedSecurity,
    'docs/API_SURFACE.md': SURFACE(rows),
    'lakefile.lean': fixture.get('lakefile.lean').replace(PIN, C2),
  }), C2);
  const dr = drift(before, after);
  assert.deepEqual(dr.assay, { from: PIN, to: C2 });
  assert.deepEqual(dr.removed, [{ name: 'Example.sign_verify', from: 'Proved', still: 'no longer declared' }]);
  assert.deepEqual(dr.weakened, [{ name: 'Example.euf_cma_bound', from: 'Proved under assumption (key recovery is hard)', to: 'Statement only' }]);
  assert.equal(dr.changed.length, 1);
  assert.match(dr.changed[0].to, /ε \+ q \* 4/);
  const r = feedbackReport(after, { drift: dr });
  assert.match(r, /## Changes since 1111111/);
  assert.match(r, /`Example.euf_cma_bound` weakened from Proved under assumption \(key recovery is hard\) to Statement only\./);
  assert.equal(drift(null, after), null);
});

test('parameter sets written as records are listed as data', () => {
  const params = fixture.get('Example/Parameters.lean').replace('def allParamSets : List ParamSet := []',
    'def allParamSets : List ParamSet := [\n  { name := "EX-1", publicKeyBytes := 32, secretKeyBytes := 64, signatureBytes := 100 },\n  { name := "EX-3", publicKeyBytes := 48, secretKeyBytes := 96, signatureBytes := 150 }, -- a comment\n  oddOne\n]');
  const d = derive(withFiles({ 'Example/Parameters.lean': params }));
  assert.deepEqual(d.paramSets.sets.map((s) => [s.name, s.signatureBytes]), [['EX-1', 100], ['EX-3', 150]]);
  const r = feedbackReport(d);
  assert.match(r, /## Parameter sets\n\n\| name \| publicKeyBytes \| secretKeyBytes \| signatureBytes \|\n\|---\|---\|---\|---\|\n\| EX-1 \| 32 \| 64 \| 100 \|/);
});

test('the parsers on their own', () => {
  assert.deepEqual(parseLakefile('package foo\nrequire assay from git "u" @ "r"\nlean_lib A where\n  globs := #[.andSubmodules `A, .one `B.C]\nlean_lib D\n'), {
    package: 'foo', assay: { url: 'u', rev: 'r' }, libraries: [{ name: 'A', roots: ['A', 'B.C'] }, { name: 'D', roots: ['D'] }],
  });
  assert.deepEqual(parsePlan('## Target\n\n| Item | Value |\n|-|-|\n| Specification | v2 |\n\n## The scheme contract\n\n| # | Item | Status |\n|---|---|---|\n| 1 | X | Done, see PR 3 |\n| 2 | Y | in progress |\n').contract.map((c) => [c.n, isDone(c.status)]), [[1, true], [2, false]]);
  assert.deepEqual(parseHeadlines('/-! doc `example : False := x` -/\nexample (n : Nat) :\n  n = n := Foo.refl n\nexample : True := by exact @Bar.triv\n-- example : 1 = 2 := nope\n'), [
    { statement: '(n : Nat) : n = n', proof: 'Foo.refl' },
    { statement: ': True', proof: 'Bar.triv' },
  ]);
  assert.deepEqual(hypotheses('theorem t {α : Type} [Group α] (x : α) (hx : f (g x) = (1 : α)) (h : P) : Q'), [
    { name: 'hx', type: 'f (g x) = (1 : α)' },
    { name: 'h', type: 'P' },
  ]);
  assert.deepEqual(parseParamSets('def other := 1'), { sets: [], unread: 0, found: false });
});

test('report cells keep their table: pipes and backslashes from the repository are escaped', () => {
  const d = derive(fixture);
  d.surface = [{ name: 'Example.card_le', listedAs: 'card_le', status: 'Proved under assumption (a\\|b)', category: 'assumption', found: { module: 'Example/A.lean', name: 'Example.card_le', line: 1 }, statement: '', hypotheses: [{ name: 'h', type: 's \\ t ⊆ |G|' }, { name: 'h2', type: 'x \\|y' }], frozen: true }];
  const r = feedbackReport(d);
  const row = r.split('\n').find((l) => l.startsWith('| `Example.card_le`'));
  // Every pipe inside the row's content is escaped, so the row has its four cells.
  const unescaped = [...row.matchAll(/(?<!\\)(?:\\\\)*\|/g)].length;
  assert.equal(unescaped, 5, row);
  assert.match(row, /\| Proved under assumption \(a\\\\\\\|b\) \|/);
  assert.match(row, /`h : s \\ t ⊆ \\\|G\\\|`/);
  assert.match(row, /`h2 : x \\\\\\\|y`/);
});

test('a headline whose statement has a named argument names its real proof', () => {
  assert.deepEqual(parseHeadlines('example (hHard : Hard p (ε := 1)) : Bound p := Example.euf_cma_bound p hHard\nexample : True := by\n  exact @Bar.triv\n'), [
    { statement: '(hHard : Hard p (ε := 1)) : Bound p', proof: 'Example.euf_cma_bound' },
    { statement: ': True', proof: 'Bar.triv' },
  ]);
});

test('a parameter record with an expression or a hexadecimal value is unread, never truncated', () => {
  const src = 'def allParamSets : List ParamSet := [\n  { name := "A, B", publicKeyBytes := 32 },\n  { name := "X", publicKeyBytes := 2 * 16 },\n  { name := "Y", secretKeyBytes := 0x40 }\n]';
  assert.deepEqual(parseParamSets(src), { sets: [{ name: 'A, B', publicKeyBytes: 32 }], unread: 2, found: true });
});

test('a table row resolves its names within the modules it lists', () => {
  const other = 'namespace Example.A\n\ndef allParamSets : Nat := 0\n\nend Example.A\n';
  const d = derive(withFiles({ 'Example/A.lean': other }));
  assert.equal(d.surface.find((s) => s.listedAs === 'allParamSets').found.name, 'Example.allParamSets');
  // Two suffix matches in the listed modules, and no exact one: none, reported.
  const both = derive(withFiles({ 'Example/A.lean': other, 'docs/API_SURFACE.md': SURFACE('| `allParamSets` | `Example/A.lean`, `Example/Parameters.lean` | Data |') }));
  assert.equal(both.surface.at(-1).found, null);
});

test('gates inputs read YAML quoting: an empty quoted command is empty', () => {
  const wf = (v) => `jobs:\n  gates:\n    uses: swva-technologies/assay/.github/workflows/assay-gates.yml@${PIN}\n    with:\n      roots: Example\n      differential-command: ${v}\n`;
  assert.equal(gatesInputs(wf("''")).differentialCommand, '');
  assert.equal(gatesInputs(wf('""')).differentialCommand, '');
  assert.equal(gatesInputs(wf("'' # none yet")).differentialCommand, '');
  assert.equal(gatesInputs(wf("'./run ''x'''")).differentialCommand, "./run 'x'");
  assert.equal(gatesInputs(wf('./scripts/diff.sh # the driver')).differentialCommand, './scripts/diff.sh');
  assert.equal(yamlScalar('"a\\tb"'), 'a\tb');
  const r = feedbackReport(derive(withFiles({ '.github/workflows/lean4-build.yml': `${fixture.get('.github/workflows/lean4-build.yml')}      differential-command: ''\n` })));
  assert.match(r, /No `differential-command` in the gates workflow/);
});

test('a hypothesis with a set-builder pipe stays in its table cell', () => {
  const sec = SECURITY.replace('(hHard : KeyRecoveryHard p (ε := 1))', '(hPos : ∀ x ∈ {n : Nat | n > 0}, P x)');
  const d = derive(withFiles({ 'Example/Security.lean': sec, 'docs/API_SURFACE.md': SURFACE(ROWS) }));
  const row = feedbackReport(d).split('\n').find((l) => l.startsWith('| `Example.euf_cma_bound`'));
  assert.equal([...row.matchAll(/(?<!\\)(?:\\\\)*\|/g)].length, 5, row);
  assert.match(row, /`hPos : ∀ x ∈ \{n : Nat \\\| n > 0\}, P x`/);
});
