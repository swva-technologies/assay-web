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
   a power of two); otherwise the value is shown as it is.

   A size check may also give `parts(row)`: the fields the size is the sum
   of, as [{ key, bits }] in the order they are encoded. Its `run` sums
   them, so a map's anatomy (what a key or a signature is made of, to
   scale) draws exactly what the check computes. */

import { challengeCount, log2Big } from '../../js/lib/challenge.js';

/* NIST's categories 1, 3 and 5 are defined by key search on AES-128, -192
   and -256; a term of a forgery bound meant to reach the category is held to
   2^-128, 2^-192, 2^-256. Categories 2 and 4 are defined by collision search
   and are not given a λ here. */
const LAMBDA = { 1: 128, 3: 192, 5: 256 };

function wholeNumbers(r, keys) {
  for (const k of keys) if (!Number.isInteger(r[k]) || r[k] < 0) throw new Error(`${r.set}: ${k} must be a whole number`);
}

/* SDitH's arities μ = (μ_1, …, μ_d), written in the table as "4,4,4,3". */
function arities(r) {
  const mu = typeof r.mu === 'string' ? r.mu.split(',').map((x) => Number(x.trim())) : [];
  if (!mu.length || mu.some((x) => !Number.isInteger(x) || x < 2)) throw new Error(`${r.set}: μ must list whole numbers of at least 2, such as "4,4,4,3"`);
  return mu;
}

/* w · Σ (μ_i − 1): the witness keeps μ_i − 1 bits of each elementary vector. */
function witnessBits(r) {
  return r.w * arities(r).reduce((s, x) => s + x - 1, 0);
}

/* LM-OTS cuts an n-byte hash into u = ⌈8n / w⌉ digits of w bits and adds a
   checksum of v digits, one chain for each (RFC 8554, Appendix B). */
function lmsChainCount(r) {
  wholeNumbers(r, ['n', 'w']);
  if (r.n < 1 || ![1, 2, 4, 8].includes(r.w)) throw new Error(`${r.set}: n is at least 1 and w is 1, 2, 4 or 8`);
  const u = Math.ceil((8 * r.n) / r.w);
  const sumBits = ((2 ** r.w - 1) * u).toString(2).length; // ⌊log₂⌋ + 1
  return u + Math.ceil(sumBits / r.w);
}

/* One LMS signature: the leaf number, the LM-OTS signature (type, C and p
   chain values), the tree type and the authentication path of h hashes
   (RFC 8554, §4.5 and §5.4), in bytes. */
function lmsSignatureBytes(r, h) {
  wholeNumbers(r, ['n', 'p']);
  return { ots: 4 + 4 + r.n * (r.p + 1), path: 4 + h * r.n };
}

/* A size check's rows: the sum of its parts against a column of the table,
   in bytes. */
function sizeRows(check, rows, column) {
  return rows.map((r) => {
    wholeNumbers(r, [column]);
    const bits = check.parts(r).reduce((n, p) => n + p.bits, 0n);
    if (bits % 8n !== 0n) throw new Error(`${r.set}: ${bits} bits is not a whole number of bytes`);
    return { set: String(r.set), value: `${bits / 8n} B`, target: `${r[column]} B`, meets: bits === 8n * BigInt(r[column]) };
  });
}

/** Parts given in bytes, as [key, bytes] in encoded order. */
const byteParts = (list) => list.map(([key, bytes]) => ({ key, bits: 8n * BigInt(bytes) }));

/* SLH-DSA's WOTS+ has 2n message digits and 3 checksum digits, as its
   digits have lg_w = 4 bits in every set (FIPS 205, §5). */
const slhdsaChains = (r) => 2 * r.n + 3;

function slhdsaRow(r) {
  wholeNumbers(r, ['n', 'h', 'd', 'a', 'k']);
  if (r.d < 1 || r.h % r.d !== 0) throw new Error(`${r.set}: the d layers divide the height h`);
}

/* UOV and MAYO store m quadratic forms as upper-triangular matrices in three
   blocks: P1 (vinegar), P2 (vinegar by oil) and P3 (oil). An r-by-r upper
   triangle has r(r + 1)/2 entries. */
const triangle = (r) => (r * (r + 1)) / 2;

/* UOV: as many oil variables as equations, v = n - m, and field elements of
   log₂ q bits, packed. `fieldParts` takes [key, bits] pairs. */
function uovRow(r) {
  wholeNumbers(r, ['n', 'm', 'q']);
  if (![16, 256].includes(r.q)) throw new Error(`${r.set}: q is 16 or 256`);
  if (r.m < 1 || r.n <= r.m) throw new Error(`${r.set}: n is larger than m`);
  return { v: r.n - r.m, e: Math.log2(r.q) };
}
const fieldParts = (list) => list.map(([key, bits]) => ({ key, bits: BigInt(bits) }));

function mayoRow(r) {
  wholeNumbers(r, ['n', 'm', 'o', 'k', 'salt']);
  if (r.m % 2 !== 0 || r.o < 1 || r.k < 1 || r.o >= r.n) throw new Error(`${r.set}: m is even, k ≥ 1 and 1 ≤ o < n`);
}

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
    /* The signature's fields in the order §8.2 lists them, each with the
       term of the size formula that counts it. τℓ is the τ − 1 correction
       vectors and the witness commitment d, each of ℓ bits; the opening is
       T_open·λ + n_leafcom·λτ. */
    parts(r) {
      for (const k of ['lambda', 'tau', 'ell', 'topen', 'nleafcom', 'nmult']) if (!Number.isInteger(r[k]) || r[k] < 0) throw new Error(`${r.set}: ${k} must be a whole number`);
      if (r.tau < 1) throw new Error(`${r.set}: τ counts the small VOLEs, at least 1`);
      const dzk = 7n;
      const [lambda, tau, ell, topen, nleafcom, nmult] = ['lambda', 'tau', 'ell', 'topen', 'nleafcom', 'nmult'].map((k) => BigInt(r[k]));
      const nbar = 8n * ((nmult + 7n) / 8n);
      return [
        { key: 'corrections', bits: (tau - 1n) * ell },
        { key: 'gate-corrections', bits: (dzk + 3n) * nbar },
        { key: 'vole-check', bits: 4n * lambda },
        { key: 'witness', bits: ell },
        { key: 'proof', bits: (dzk - 1n) * lambda },
        { key: 'opening', bits: topen * lambda + nleafcom * lambda * tau },
        { key: 'challenge', bits: lambda },
        { key: 'iv', bits: 128n },
        { key: 'counter', bits: 32n },
      ];
    },
    run(rows) {
      return rows.map((r) => {
        if (!Number.isInteger(r.sig) || r.sig < 0) throw new Error(`${r.set}: sig must be a whole number`);
        const bits = this.parts(r).reduce((n, p) => n + p.bits, 0n);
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
    /* pk = x ‖ y: the input block, then β output blocks. */
    parts(r) {
      if (![128, 192, 256].includes(r.lambda)) throw new Error(`${r.set}: λ must be 128, 192 or 256`);
      let nst;
      let beta;
      if (r.variant === 'FAEST') { nst = 128; beta = Math.ceil(r.lambda / 128); } else if (r.variant === 'FAEST-EM') { nst = r.lambda; beta = 1; } else throw new Error(`${r.set}: variant must be FAEST or FAEST-EM`);
      return [{ key: 'input', bits: BigInt(nst) }, { key: 'output', bits: BigInt(beta * nst) }];
    },
    run(rows) {
      return rows.map((r) => {
        if (!Number.isInteger(r.pk)) throw new Error(`${r.set}: pk must be a whole number`);
        const bits = this.parts(r).reduce((n, p) => n + p.bits, 0n);
        const bytes = Number(bits) / 8;
        return { set: String(r.set), value: `${bytes} B`, target: `${r.pk} B`, meets: bytes === r.pk };
      });
    },
  },
  'sdith-public-key-size': {
    title: 'The public key size follows from the parameters',
    formula: 'bytes = (λ + (n − k)) / 8: the seed of H′ and the syndrome y (SDitH v3.0, §4.2)',
    columns: ['set', 'lambda', 'codim', 'pk'],
    /* pk = (seed_pk, y): the λ-bit seed of H′, then the syndrome of n − k
       bits (§4.2). */
    parts(r) {
      wholeNumbers(r, ['lambda', 'codim']);
      return [{ key: 'seed', bits: BigInt(r.lambda) }, { key: 'syndrome', bits: BigInt(r.codim) }];
    },
    run(rows) {
      return rows.map((r) => {
        wholeNumbers(r, ['pk']);
        const bits = Number(this.parts(r).reduce((n, p) => n + p.bits, 0n));
        if (bits % 8 !== 0) throw new Error(`${r.set}: ${bits} bits is not a whole number of bytes`);
        return { set: String(r.set), value: `${bits / 8} B`, target: `${r.pk} B`, meets: bits / 8 === r.pk };
      });
    },
  },
  'sdith-secret-key-size': {
    title: 'The secret key size follows from the parameters',
    formula: 'bytes = ⌈(λ + (n − k) + w · Σ (μ_i − 1)) / 8⌉: the seed of H′, the syndrome y and the witness (SDitH v3.0, §4.2)',
    columns: ['set', 'lambda', 'codim', 'w', 'mu', 'sk'],
    /* sk = (seed_pk, y, wit): the public key's two fields, then the witness
       of w · Σ (μ_i − 1) bits (§4.2). The formula rounds the whole key up
       to bytes; the witness is the last field, so the padding is counted
       with it: its part is the witness and the bits that fill its last
       byte. */
    parts(r) {
      wholeNumbers(r, ['lambda', 'codim', 'w']);
      const head = r.lambda + r.codim;
      const bytes = Math.ceil((head + witnessBits(r)) / 8);
      return [{ key: 'seed', bits: BigInt(r.lambda) }, { key: 'syndrome', bits: BigInt(r.codim) }, { key: 'witness', bits: BigInt(8 * bytes - head) }];
    },
    run(rows) {
      return rows.map((r) => {
        wholeNumbers(r, ['sk']);
        const bits = this.parts(r).reduce((n, p) => n + p.bits, 0n);
        const bytes = Number(bits / 8n);
        return { set: String(r.set), value: `${bytes} B`, target: `${r.sk} B`, meets: bytes === r.sk };
      });
    },
  },
  'sdith-signature-size': {
    title: 'The signature size follows from the parameters',
    formula: 'bits = 3λ + (τ − 1)(|wit|₂ + (d − 1)λ + λ + B) + (λ + B) + |wit|₂ + (d − 1)λ + λT_open + 2λτ + 32, with |wit|₂ = 8⌈w · Σ (μ_i − 1) / 8⌉ and d the number of arities μ_i (SDitH v3.0, §4.2); bytes = bits / 8',
    columns: ['set', 'lambda', 'tau', 'w', 'mu', 'b', 'topen', 'sig'],
    /* The signature's fields in the order Algorithm 3 serialises them,
       σ = salt ‖ h_piop ‖ aux ‖ pdecom ‖ (α_2, …, α_d), each with the term
       of §4.2's formula that counts it. 3λ is the λ-bit salt and the
       2λ-bit h_piop; aux is the τ − 1 corrections, then α′_plain and Δ_wit
       (Algorithm 10, line 25); pdecom is the 32-bit counter and the BAVC
       opening, T_open nodes of λ bits and τ leaf commitments of 2λ bits
       (Algorithms 8 and 11). */
    parts(r) {
      wholeNumbers(r, ['lambda', 'tau', 'w', 'b', 'topen']);
      if (r.tau < 1) throw new Error(`${r.set}: τ counts repetitions, at least 1`);
      const [lambda, tau, b, topen] = [r.lambda, r.tau, r.b, r.topen].map(BigInt);
      const d = BigInt(arities(r).length);
      const wit = 8n * ((BigInt(witnessBits(r)) + 7n) / 8n);
      return [
        { key: 'salt', bits: lambda },
        { key: 'hash', bits: 2n * lambda },
        { key: 'corrections', bits: (tau - 1n) * (wit + (d - 1n) * lambda + lambda + b) },
        { key: 'consistency', bits: lambda + b },
        { key: 'witness', bits: wit },
        { key: 'counter', bits: 32n },
        { key: 'nodes', bits: lambda * topen },
        { key: 'commitments', bits: 2n * lambda * tau },
        { key: 'coefficients', bits: (d - 1n) * lambda },
      ];
    },
    run(rows) {
      return rows.map((r) => {
        wholeNumbers(r, ['sig']);
        const bits = this.parts(r).reduce((n, p) => n + p.bits, 0n);
        if (bits % 8n !== 0n) throw new Error(`${r.set}: ${bits} bits is not a whole number of bytes`);
        const bytes = bits / 8n;
        return { set: String(r.set), value: `${bytes} B`, target: `${r.sig} B`, meets: bytes === BigInt(r.sig) };
      });
    },
  },
  'sdith-soundness': {
    title: 'Repetitions and grinding reach λ bits',
    formula: 'τκ − log₂ d + w_pow ≥ λ, that is (d / N^τ) · 2^(−w_pow) ≤ 2^(−λ) with N = 2^κ and d the number of arities μ_i (SDitH v3.0, §2.2 and §4.1)',
    columns: ['set', 'lambda', 'tau', 'kappa', 'wpow', 'mu'],
    display: (value) => `${value} bits`,
    run(rows) {
      return rows.map((r) => {
        wholeNumbers(r, ['lambda', 'tau', 'kappa', 'wpow']);
        const d = arities(r).length;
        const exponent = BigInt(r.tau * r.kappa + r.wpow);
        const meets = 2n ** exponent >= BigInt(d) * 2n ** BigInt(r.lambda);
        return { set: String(r.set), value: (r.tau * r.kappa + r.wpow - Math.log2(d)).toFixed(2), target: `${r.lambda} bits`, meets };
      });
    },
  },
  'sdith-consistency': {
    title: 'B covers every pair of repetitions',
    formula: 'C(τ, 2) · 2^(−(λ+B)) ≤ 2^(−λ), that is C(τ, 2) ≤ 2^B (SDitH v3.0, §2.1)',
    columns: ['set', 'tau', 'b'],
    display: (value) => `2^${value}`,
    run(rows) {
      return rows.map((r) => {
        wholeNumbers(r, ['tau', 'b']);
        const pairs = (r.tau * (r.tau - 1)) / 2;
        return { set: String(r.set), value: Math.log2(Math.max(pairs, 1)).toFixed(2), target: `2^${r.b}`, meets: BigInt(pairs) <= 2n ** BigInt(r.b) };
      });
    },
  },
  'lms-chain-count': {
    title: 'The number of chains follows from the hash and the digit size',
    formula: 'p = u + v, with u = ⌈8n / w⌉ message digits and v = ⌈(⌊log₂((2^w − 1) · u)⌋ + 1) / w⌉ checksum digits (RFC 8554, Appendix B)',
    columns: ['set', 'n', 'w', 'p'],
    run(rows) {
      return rows.map((r) => {
        wholeNumbers(r, ['p']);
        const p = lmsChainCount(r);
        return { set: String(r.set), value: `${p}`, target: `${r.p}`, meets: p === r.p };
      });
    },
  },
  'lms-public-key-size': {
    title: 'The public key size follows from its format',
    formula: 'bytes = 4 + 4 + 4 + 16 + n: the number of levels, the two type codes, the identifier I and the root (RFC 8554, §5.3 and §6.1)',
    columns: ['set', 'n', 'pk'],
    parts(r) {
      wholeNumbers(r, ['n']);
      return byteParts([['levels', 4], ['types', 8], ['identifier', 16], ['root', r.n]]);
    },
    run(rows) { return sizeRows(this, rows, 'pk'); },
  },
  'lms-signature-size': {
    title: 'The one-tree signature size follows from its format',
    formula: 'bytes = 4 + 4 + (4 + n + n · p) + 4 + n · h: the level count, the leaf number, the one-time signature, the tree type and the path (RFC 8554, §4.5, §5.4 and §6.2, for L = 1)',
    columns: ['set', 'n', 'p', 'h', 'sig'],
    /* u32str(L − 1), then the LMS signature u32str(q) ‖ u32str(otstype) ‖
       C ‖ y[0] ‖ … ‖ y[p−1] ‖ u32str(type) ‖ path[0] ‖ … ‖ path[h−1]. The
       two four-byte numbers at the front are one part. */
    parts(r) {
      wholeNumbers(r, ['n', 'p', 'h']);
      return byteParts([['numbers', 8], ['ots-type', 4], ['randomizer', r.n], ['chains', r.n * r.p], ['tree-type', 4], ['path', r.n * r.h]]);
    },
    run(rows) { return sizeRows(this, rows, 'sig'); },
  },
  'lms-two-level-signature-size': {
    title: 'The two-level signature size follows from its format',
    formula: 'bytes = 4 + S(h) + (24 + n) + S(10), with S(h) = 8 + n(p + 1) + 4 + n · h: the level count, the top tree’s signature, the lower tree’s public key, and the lower tree’s signature, for a lower tree of height 10 (RFC 8554, §5.3, §5.4 and §6.2)',
    columns: ['set', 'n', 'p', 'h', 'sig2'],
    parts(r) {
      wholeNumbers(r, ['h']);
      const top = lmsSignatureBytes(r, r.h);
      const low = lmsSignatureBytes(r, 10);
      return byteParts([['levels', 4], ['top-ots', top.ots], ['top-path', top.path], ['lower-key', 24 + r.n], ['lower-ots', low.ots], ['lower-path', low.path]]);
    },
    run(rows) { return sizeRows(this, rows, 'sig2'); },
  },
  'slhdsa-public-key-size': {
    title: 'The public key size follows from n',
    formula: 'bytes = 2n: PK.seed and PK.root (FIPS 205, §9.1)',
    columns: ['set', 'n', 'pk'],
    parts(r) {
      wholeNumbers(r, ['n']);
      return byteParts([['seed', r.n], ['root', r.n]]);
    },
    run(rows) { return sizeRows(this, rows, 'pk'); },
  },
  'slhdsa-secret-key-size': {
    title: 'The private key size follows from n',
    formula: 'bytes = 4n: SK.seed, SK.prf, PK.seed and PK.root (FIPS 205, §9.1)',
    columns: ['set', 'n', 'sk'],
    parts(r) {
      wholeNumbers(r, ['n']);
      return byteParts([['sk-seed', r.n], ['sk-prf', r.n], ['pk-seed', r.n], ['pk-root', r.n]]);
    },
    run(rows) { return sizeRows(this, rows, 'sk'); },
  },
  'slhdsa-signature-size': {
    title: 'The signature size follows from the parameters',
    formula: 'bytes = n · (1 + k(1 + a) + h + d(2n + 3)): the randomizer, the FORS signature, and d XMSS signatures of 2n + 3 chain values and h / d path hashes each (FIPS 205, §7, §8 and §9.2)',
    columns: ['set', 'n', 'h', 'd', 'a', 'k', 'sig'],
    /* SIG = R ‖ SIG_FORS ‖ SIG_HT, and SIG_HT is one XMSS signature for each
       layer from the bottom up; the bottom one is a part of its own. */
    parts(r) {
      slhdsaRow(r);
      const xmss = r.n * (slhdsaChains(r) + r.h / r.d);
      return byteParts([['randomizer', r.n], ['fors', r.n * r.k * (1 + r.a)], ['bottom-layer', xmss], ['upper-layers', (r.d - 1) * xmss]]);
    },
    run(rows) { return sizeRows(this, rows, 'sig'); },
  },
  'slhdsa-digest-size': {
    title: 'The digest length follows from what it selects',
    formula: 'm = ⌈k · a / 8⌉ + ⌈(h − h / d) / 8⌉ + ⌈h / (8d)⌉ bytes: the FORS indices, the tree and the leaf (FIPS 205, §9.2)',
    columns: ['set', 'h', 'd', 'a', 'k', 'm'],
    run(rows) {
      return rows.map((r) => {
        slhdsaRow(r);
        wholeNumbers(r, ['m']);
        const m = Math.ceil((r.k * r.a) / 8) + Math.ceil((r.h - r.h / r.d) / 8) + Math.ceil(r.h / (8 * r.d));
        return { set: String(r.set), value: `${m} B`, target: `${r.m} B`, meets: m === r.m };
      });
    },
  },
  'uov-public-key-size': {
    title: 'The compressed public key size follows from the parameters',
    formula: 'bytes = 16 + m · m(m + 1)/2 · log₂(q) / 8: the public seed and the oil blocks of m equations (UOV v3.0, §3.3)',
    columns: ['set', 'n', 'm', 'q', 'cpk'],
    parts(r) {
      const { e } = uovRow(r);
      return fieldParts([['seed', 128], ['p3', r.m * triangle(r.m) * e]]);
    },
    run(rows) { return sizeRows(this, rows, 'cpk'); },
  },
  'uov-expanded-public-key-size': {
    title: 'The expanded public key size follows from the parameters',
    formula: 'bytes = m · n(n + 1)/2 · log₂(q) / 8: m upper-triangular matrices (UOV v3.0, §3.3)',
    columns: ['set', 'n', 'm', 'q', 'epk'],
    parts(r) {
      const { v, e } = uovRow(r);
      return fieldParts([['p1', r.m * triangle(v) * e], ['p2', r.m * v * r.m * e], ['p3', r.m * triangle(r.m) * e]]);
    },
    run(rows) { return sizeRows(this, rows, 'epk'); },
  },
  'uov-expanded-secret-key-size': {
    title: 'The expanded secret key size follows from the parameters',
    formula: 'bytes = 32 + (v·m + m · v(v + 1)/2 + m · v·m) · log₂(q) / 8 with v = n − m: the seed, O, P1 and S (UOV v3.0, §3.3)',
    columns: ['set', 'n', 'm', 'q', 'esk'],
    parts(r) {
      const { v, e } = uovRow(r);
      return fieldParts([['seed', 256], ['oil', v * r.m * e], ['p1', r.m * triangle(v) * e], ['s', r.m * v * r.m * e]]);
    },
    run(rows) { return sizeRows(this, rows, 'esk'); },
  },
  'uov-signature-size': {
    title: 'The signature size follows from the parameters',
    formula: 'bytes = n · log₂(q) / 8 + 16: the preimage and the salt (UOV v3.0, §3.3)',
    columns: ['set', 'n', 'm', 'q', 'sig'],
    /* s = (v + O x, x): the first v = n - m elements, then the last m. */
    parts(r) {
      const { v, e } = uovRow(r);
      return fieldParts([['vinegar', v * e], ['oil', r.m * e], ['salt', 128]]);
    },
    run(rows) { return sizeRows(this, rows, 'sig'); },
  },
  'mayo-public-key-size': {
    title: 'The public key size follows from the parameters',
    formula: 'bytes = 16 + m · o(o + 1)/2 / 2: the public seed and the oil blocks of m equations, two field elements to a byte (MAYO round 3, §2.1.1)',
    columns: ['set', 'n', 'm', 'o', 'k', 'salt', 'pk'],
    parts(r) {
      mayoRow(r);
      return fieldParts([['seed', 128], ['p3', r.m * triangle(r.o) * 4]]);
    },
    run(rows) { return sizeRows(this, rows, 'pk'); },
  },
  'mayo-signature-size': {
    title: 'The signature size follows from the parameters',
    formula: 'bytes = ⌈n · k / 2⌉ + salt bytes: k points of n field elements, two to a byte, and the salt (MAYO round 3, §2.1.1)',
    columns: ['set', 'n', 'm', 'o', 'k', 'salt', 'sig'],
    parts(r) {
      mayoRow(r);
      return byteParts([['points', Math.ceil((r.n * r.k) / 2)], ['salt', r.salt]]);
    },
    run(rows) { return sizeRows(this, rows, 'sig'); },
  },
  'mayo-shape': {
    title: 'The parameters satisfy the four conditions of the construction',
    formula: 'k · o ≥ m, k(k + 1)/2 ≤ m, n − o ≥ m and k < n − o (MAYO round 3, §2.1.1); the first is shown',
    columns: ['set', 'n', 'm', 'o', 'k', 'salt'],
    run(rows) {
      return rows.map((r) => {
        mayoRow(r);
        const meets = r.k * r.o >= r.m && triangle(r.k) <= r.m && r.n - r.o >= r.m && r.k < r.n - r.o;
        return { set: String(r.set), value: `k · o = ${r.k * r.o}`, target: `m = ${r.m}`, meets };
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

/** The parts a size check sums, per parameter set: [{ set, parts: [{ key,
    bits }] }] with bits as BigInt. Throws when the check has no parts or
    cannot read the table. */
export function checkParts(id, table) {
  const check = typeof id === 'string' && Object.hasOwn(CHECKS, id) ? CHECKS[id] : null;
  if (!check) throw new Error(`no check ${JSON.stringify(id)}`);
  if (typeof check.parts !== 'function') throw new Error(`check ${id} does not say what its size is made of`);
  const keys = (table?.columns ?? []).map((c) => c.key);
  const missing = check.columns.filter((k) => !keys.includes(k));
  if (missing.length) throw new Error(`the parameter table lacks ${missing.join(', ')}`);
  return table.rows.map((r) => ({ set: String(r.set), parts: check.parts(r) }));
}
