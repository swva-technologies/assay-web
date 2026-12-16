/* The public GitHub API, read only, for the ingests (scripts/ingest.mjs,
   scripts/ingest-scheme.mjs). Nothing is written to GitHub. */

import { execFileSync } from 'node:child_process';

/* The public GitHub API, read only: with GITHUB_TOKEN when set (CI), else
   through the gh command line when it is installed and signed in, else
   anonymously (a low rate limit). */
export async function github(path) {
  if (!process.env.GITHUB_TOKEN) {
    try {
      return JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    } catch { /* no gh, or not signed in: ask anonymously */ }
  }
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'assay-web-ingest' };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/${path}`, { headers });
  if (!res.ok) throw new Error(`GitHub API ${path}: ${res.status}`);
  return res.json();
}

/* How each gate step ended in the run of the gates at `commit`: the check
   run of a GitHub Actions job whose steps include the gates' steps. Null
   when there is none, unless `required`. */
export async function gateResults(repository, commit, steps, { required = false } = {}) {
  const runs = (await github(`repos/${repository}/commits/${commit}/check-runs?per_page=100`)).check_runs
    .filter((r) => r.app?.slug === 'github-actions' && r.status === 'completed');
  const names = new Set(steps.map((s) => s.name));
  for (const r of runs) {
    const job = await github(`repos/${repository}/actions/jobs/${r.id}`);
    const ran = (job.steps ?? []).filter((s) => names.has(s.name));
    if (ran.length < names.size / 2) continue;
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+\/job\/\d+$/.test(job.html_url)) throw new Error(`unexpected job url ${job.html_url}`);
    return {
      job: r.name,
      url: job.html_url,
      steps: steps.map((s) => ({ name: s.name, conclusion: ran.find((x) => x.name === s.name)?.conclusion ?? 'not run' })),
    };
  }
  if (required) throw new Error(`no run of the gates at ${repository}@${commit}`);
  return null;
}

/** A file of a public repository at a commit, as text; null when absent. */
export async function fileAt(repository, commit, path) {
  try {
    const r = await github(`repos/${repository}/contents/${path}?ref=${commit}`);
    return r.encoding === 'base64' ? Buffer.from(r.content, 'base64').toString('utf8') : null;
  } catch {
    return null;
  }
}
