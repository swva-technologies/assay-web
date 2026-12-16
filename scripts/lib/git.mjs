/* Anonymous checkouts of public repositories at a commit, for grounding and
   the pin report. No credential helper is consulted, so a repository that is
   not public cannot be fetched: the site cites published code only. */

import { mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/** A shallow checkout of `repository` at `commit` (a 40-hex id). With
    `localDir`, that checkout is used instead, and must be at the commit. */
export async function checkout(repository, commit, localDir) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`${commit} is not a commit id`);
  if (localDir) {
    const head = git(['rev-parse', 'HEAD'], localDir);
    if (head !== commit) throw new Error(`${localDir} is at ${head}, not ${commit}`);
    return { dir: localDir, cleanup: async () => {} };
  }
  const dir = await mkdtemp(join(tmpdir(), 'checkout-'));
  git(['init', '-q'], dir);
  git(['-c', 'credential.helper=', 'fetch', '-q', '--depth', '1', `https://github.com/${repository}.git`, commit], dir);
  git(['checkout', '-q', 'FETCH_HEAD'], dir);
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

/** The commit a branch of a public repository points at. */
export function branchHead(repository, branch) {
  const out = git(['-c', 'credential.helper=', 'ls-remote', `https://github.com/${repository}.git`, `refs/heads/${branch}`]);
  const commit = out.split(/\s+/)[0];
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`no branch ${branch} in ${repository}`);
  return commit;
}
