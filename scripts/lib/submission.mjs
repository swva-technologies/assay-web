/* A submission (plan §7): a scheme's author proposes a map of their scheme,
   backed by a public reference repository made from Assay's template. The
   pull request adds three files with one id:

     content/submissions/<id>.json   the pointer: the repository, the commit
                                     the map describes, who to ask
     content/maps/<id>.json          the overlay, written by the author
     content/derived/<id>.json       the snapshot of the repository at that
                                     commit, written by the ingest
                                     (node scripts/submissions.mjs --write)

   The pointer is data only, and short: no field beyond these, a public
   repository named owner/name, a full commit id, a GitHub handle. Whether
   the repository is public is settled by the ingest, which fetches it with
   no credentials; CI runs it on every pull request. */

import { ID, COMMIT, REPO } from './schema.mjs';
import { forbiddenCharacter } from './content-json.mjs';

export const SUBMISSION_SCHEMA_ID = 'assay-web/submission@1';
const FIELDS = ['schema', 'id', 'repository', 'commit', 'contact'];
// GitHub's rule for a user or organisation name.
const HANDLE = /^@[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
// Repositories that are this site's own sources, not submissions.
const NOT_SUBMITTABLE = new Set(['swva-technologies/assay', 'swva-technologies/assay-web']);

/** Problems with a pointer; empty when it is well formed. */
export function checkSubmission(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return ['a submission is an object'];
  const errors = [];
  for (const k of Object.keys(s)) if (!FIELDS.includes(k)) errors.push(`unknown field ${JSON.stringify(k)}; a pointer has ${FIELDS.join(', ')}`);
  for (const [k, v] of Object.entries(s)) if (typeof v === 'string' && forbiddenCharacter(v)) errors.push(`${k} contains ${forbiddenCharacter(v)}`);
  if (s.schema !== SUBMISSION_SCHEMA_ID) errors.push(`schema must be "${SUBMISSION_SCHEMA_ID}"`);
  if (typeof s.id !== 'string' || !ID.test(s.id)) errors.push('id must match [a-z][a-z0-9-]{0,39}');
  if (typeof s.repository !== 'string' || !REPO.test(s.repository) || s.repository.length > 140 || /\/\.\.?$/.test(s.repository)) errors.push('repository must be owner/name');
  else if (NOT_SUBMITTABLE.has(s.repository.toLowerCase())) errors.push(`${s.repository} is one of this site's own sources, not a submission`);
  if (typeof s.commit !== 'string' || !COMMIT.test(s.commit)) errors.push('commit must be a full 40-hex commit id');
  if (typeof s.contact !== 'string' || !HANDLE.test(s.contact)) errors.push('contact must be a GitHub handle, such as @name');
  return errors;
}

/** Problems between a pointer and the rest of the content: the map it
    points at must exist, be a scheme map, and join with the snapshot of
    exactly this repository at this commit. `maps` are the overlays read
    (not yet joined), `snapshots` the ids under content/derived/. */
export function submissionProblems(s, { maps, snapshots }) {
  const errors = [];
  const m = maps.find((x) => x.id === s.id);
  if (!m) errors.push(`no map content/maps/${s.id}.json; a submission adds its map`);
  else if (m.subject !== 'scheme') errors.push(`content/maps/${s.id}.json is not a scheme map`);
  else if (m.derived !== undefined && m.derived !== s.id) errors.push(`content/maps/${s.id}.json joins the snapshot ${m.derived}; a submitted map joins its own, ${s.id}`);
  if (!snapshots.includes(s.id)) errors.push(`no snapshot content/derived/${s.id}.json; run node scripts/submissions.mjs --write`);
  return errors;
}

const MODULE_NAME = /^[A-Za-z_][\w']*(\.[A-Za-z_][\w']*)*$/;
const LEAN_PATH = /^[A-Za-z0-9_]+(\/[A-Za-z0-9_]+)*\.lean$/;

/** Problems with the shape of a scheme snapshot, as far as the join and the
    page read it: the ingest writes it, but it arrives in a pull request like
    everything else. */
export function checkSchemeSnapshot(d) {
  const errors = [];
  if (!d || typeof d !== 'object') return ['a snapshot is an object'];
  if (!REPO.test(d.repository ?? '') || !COMMIT.test(d.commit ?? '')) errors.push('repository and commit are required');
  if (!Array.isArray(d.modules)) return [...errors, 'modules is a list'];
  for (const [i, m] of d.modules.entries()) {
    const ok = m && MODULE_NAME.test(m.name ?? '') && LEAN_PATH.test(m.path ?? '')
      && Array.isArray(m.imports) && m.imports.every((x) => typeof x === 'string' && MODULE_NAME.test(x))
      && Array.isArray(m.declarations) && (m.title === null || m.title === undefined || typeof m.title === 'string');
    if (!ok) errors.push(`modules[${i}]: name, path (a .lean file), imports (module names), declarations (a list) and an optional title are required`);
  }
  return errors;
}
