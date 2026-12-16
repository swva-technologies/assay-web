/* The workflows: pinned actions, no stored token, no privileged triggers,
   and a deploy that publishes only a pushed commit of main that passed CI. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '../../.github/workflows');
const workflows = await Promise.all((await readdir(DIR)).filter((n) => n.endsWith('.yml'))
  .map(async (n) => [n, await readFile(join(DIR, n), 'utf8')]));

for (const [name, text] of workflows) {
  test(`${name}: hardened`, () => {
    for (const [, action] of text.matchAll(/uses:\s*(\S+)/g)) assert.match(action, /@[0-9a-f]{40}$/, `${action} is pinned by commit`);
    for (const m of text.matchAll(/actions\/checkout@\S+\n\s+with:\n((?:\s{10,}.+\n)+)/g)) assert.match(m[1], /persist-credentials: false/);
    assert.equal([...text.matchAll(/actions\/checkout@/g)].length, [...text.matchAll(/persist-credentials: false/g)].length, 'every checkout drops the token');
    assert.doesNotMatch(text, /pull_request_target/, 'no privileged pull-request trigger');
    assert.match(text, /^permissions:\n\s+contents: read$/m, 'read-only by default');
    assert.match(text, /^concurrency:/m);
    for (const job of text.split(/\n  (?=[a-z-]+:\n)/).slice(1)) if (/runs-on:/.test(job)) assert.match(job, /timeout-minutes: \d+/);
  });
}

test('pages.yml deploys only a successful CI run of a push to this repository’s main', () => {
  const text = workflows.find(([n]) => n === 'pages.yml')[1];
  assert.match(text, /^on:\n  workflow_run:\n    workflows: \[CI\]\n    types: \[completed\]\n    branches: \[main\]\n\n/m, 'triggered by CI alone');
  for (const guard of [
    "github.event.workflow_run.conclusion == 'success'",
    "github.event.workflow_run.event == 'push'",
    "github.event.workflow_run.head_branch == 'main'",
    'github.event.workflow_run.head_repository.full_name == github.repository',
  ]) assert.ok(text.includes(guard), guard);
  assert.match(text, /ref: \$\{\{ github\.event\.workflow_run\.head_sha \}\}/, 'deploys the commit CI checked');
  assert.match(text, /node scripts\/stage\.mjs _site/);
  const [build, deploy] = text.split(/\n  deploy:\n/);
  assert.doesNotMatch(build, /pages: write|id-token: write/, 'the build job holds no write permission');
  assert.match(deploy, /pages: write/);
  assert.match(deploy, /id-token: write/);
  assert.doesNotMatch(deploy, /actions\/checkout/, 'the deploy job runs no repository code');
});

test('ci.yml is the workflow pages.yml waits for', () => {
  assert.match(workflows.find(([n]) => n === 'ci.yml')[1], /^name: CI$/m);
});

test('pin-report.yml reports and never pushes', () => {
  const text = workflows.find(([n]) => n === 'pin-report.yml')[1];
  assert.match(text, /schedule:\n\s+- cron: /);
  assert.match(text, /issues: write/);
  assert.doesNotMatch(text, /contents: write|git push|\n\s+pull_request:/, 'it changes no code and runs on no pull request');
  assert.match(text, /node scripts\/pin-report\.mjs --out/);
});

test('ci.yml ingests submissions with no secret, and keeps their reports and a preview', () => {
  const text = workflows.find(([n]) => n === 'ci.yml')[1];
  const job = text.split(/\n  submissions:\n/)[1];
  assert.ok(job, 'a submissions job');
  assert.match(job, /node scripts\/submissions\.mjs --check --reports _reports/);
  assert.match(job, /actions\/upload-artifact@[0-9a-f]{40}/);
  assert.match(job, /node scripts\/stage\.mjs _preview/);
  assert.doesNotMatch(job, /contents: write|git push|gh api|secrets\./, 'it changes nothing and holds no secret');
  for (const [name, t] of workflows) assert.doesNotMatch(t, /\bsecrets\./, `${name}: no workflow reads a secret`);
});
