/* Recomputed checks (docs/planning/PLAN_2026-12_ASSAY_WEB.md §3.3): numeric
   goals this site decides itself, from the parameters a map publishes. This
   is the one place the site can say "Fails" on its own evidence, so each
   check is a short exact computation, tested against independent counts in
   scripts/test/checks.test.mjs, and its formula is shown beside its result.

   A check reads the map's parameter table. It names the columns it needs;
   the map check (scripts/lib/map.mjs) refuses a map whose table lacks them.
   A check returns one row per parameter set, { set, value, target, meets }:
   the number it computed and the target it met or missed, compared exactly.
   `display`, when a check has one, writes the value for the page (a log2 as
   a power of two); otherwise the value is shown as it is. */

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
    display: (value) => `2^${value}`,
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
  'faest-signature-size': {
    title: 'The signature size follows from the parameters',
    formula: 'bits = τℓ + n_mask · n̄_mult + 4λ + (d_zk − 1)λ + T_open·λ + n_leafcom·λτ + λ + 128 + 32, with d_zk = 7, n_mask = d_zk + 3 and n̄_mult = 8⌈n_mult / 8⌉ (FAEST v3, §3.1); bytes = bits / 8',
    columns: ['set', 'lambda', 'tau', 'ell', 'topen', 'nleafcom', 'nmult', 'sig'],
    run(rows) {
      return rows.map((r) => {
        for (const k of ['lambda', 'tau', 'ell', 'topen', 'nleafcom', 'nmult', 'sig']) if (!Number.isInteger(r[k]) || r[k] < 0) throw new Error(`${r.set}: ${k} must be a whole number`);
        const dzk = 7n;
        const [lambda, tau, ell, topen, nleafcom, nmult] = ['lambda', 'tau', 'ell', 'topen', 'nleafcom', 'nmult'].map((k) => BigInt(r[k]));
        const nbar = 8n * ((nmult + 7n) / 8n);
        const bits = tau * ell + (dzk + 3n) * nbar + 4n * lambda + (dzk - 1n) * lambda + topen * lambda + nleafcom * lambda * tau + lambda + 128n + 32n;
        if (bits % 8n !== 0n) throw new Error(`${r.set}: ${bits} bits is not a whole number of bytes`);
        const bytes = bits / 8n;
        return { set: String(r.set), value: `${bytes} B`, target: `${r.sig} B`, meets: bytes === BigInt(r.sig) };
      });
    },
  },
  'faest-public-key-size': {
    title: 'The public key size follows from the block sizes',
    formula: 'bytes = N_st-bits / 8 + β · N_st-bits / 8, with N_st-bits = 128 and β = ⌈λ / 128⌉ for FAEST, N_st-bits = λ and β = 1 for FAEST-EM (FAEST v3, §8.1 and Table 3.3)',
    columns: ['set', 'variant', 'lambda', 'pk'],
    run(rows) {
      return rows.map((r) => {
        if (![128, 192, 256].includes(r.lambda)) throw new Error(`${r.set}: λ must be 128, 192 or 256`);
        if (!Number.isInteger(r.pk)) throw new Error(`${r.set}: pk must be a whole number`);
        let nst;
        let beta;
        if (r.variant === 'FAEST') { nst = 128; beta = Math.ceil(r.lambda / 128); } else if (r.variant === 'FAEST-EM') { nst = r.lambda; beta = 1; } else throw new Error(`${r.set}: variant must be FAEST or FAEST-EM`);
        const bytes = nst / 8 + (beta * nst) / 8;
        return { set: String(r.set), value: `${bytes} B`, target: `${r.pk} B`, meets: bytes === r.pk };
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
