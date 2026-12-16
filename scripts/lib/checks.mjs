/* Recomputed checks (docs/planning/PLAN_2026-12_ASSAY_WEB.md §3.3): numeric
   goals this site decides itself, from the parameters a map publishes. This
   is the one place the site can say "Fails" on its own evidence, so each
   check is a short exact computation, tested against independent counts in
   scripts/test/checks.test.mjs, and its formula is shown beside its result.

   A check reads the map's parameter table. It names the columns it needs;
   the map check (scripts/lib/map.mjs) refuses a map whose table lacks them.
   A check returns one row per parameter set, { set, value, target, meets }:
   the number it computed, shown to two decimals, and the target it met or
   missed, compared exactly. */

import { challengeCount, log2Big } from '../../js/lib/challenge.js';

/* NIST's categories 1, 3 and 5 are defined by key search on AES-128, -192
   and -256; a term of a forgery bound meant to reach the category is held to
   2^-128, 2^-192, 2^-256. Categories 2 and 4 are defined by collision search
   and are not given a λ here. */
const LAMBDA = { 1: 128, 3: 192, 5: 256 };

export const CHECKS = {
  'challenge-space': {
    title: 'The challenge space reaches 2^λ',
    formula: 'C(t, w) · (s − 1)^w ≥ 2^λ, with λ = 128, 192 or 256 for NIST categories 1, 3 and 5',
    columns: ['set', 'category', 't', 'w', 's'],
    run(rows) {
      return rows.map((r) => {
        const lambda = LAMBDA[r.category];
        if (lambda === undefined) throw new Error(`${r.set}: category ${r.category} has no λ here (1, 3 or 5)`);
        for (const k of ['t', 'w', 's']) if (!Number.isInteger(r[k]) || r[k] < 0) throw new Error(`${r.set}: ${k} must be a whole number`);
        if (r.s < 2) throw new Error(`${r.set}: s counts the public codes, at least 2`);
        const count = challengeCount(r.t, r.w, r.s - 1);
        return { set: String(r.set), value: log2Big(count).toFixed(2), target: `2^${lambda}`, meets: count >= 2n ** BigInt(lambda) };
      });
    },
  },
};

/** Run a check over a parameter table: { meets, rows }. Throws on a table
    the check cannot read. */
export function runCheck(id, table) {
  const check = typeof id === 'string' && Object.hasOwn(CHECKS, id) ? CHECKS[id] : null;
  if (!check) throw new Error(`no check ${JSON.stringify(id)}`);
  const keys = (table?.columns ?? []).map((c) => c.key);
  const missing = check.columns.filter((k) => !keys.includes(k));
  if (missing.length) throw new Error(`the parameter table lacks ${missing.join(', ')}`);
  const rows = check.run(table.rows);
  return { meets: rows.length > 0 && rows.every((r) => r.meets), rows };
}
