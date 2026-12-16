/* A toy of the group-action identification round: monomial maps acting on
   linear codes over F_7, codes written in reduced row echelon form. Pure
   logic, no DOM; checked exhaustively in scripts/test/monomial.test.mjs.

   A code is the row space of a k × n generator matrix G. A monomial map
   moves position i of every word to position perm[i] and multiplies it by
   scale[i] ≠ 0; in matrix terms x ↦ x Q with Q a permutation matrix times
   an invertible diagonal one. RREF(G) depends only on the code (it is a
   canonical form for row operations), so RREF(G Q) is "the code G carried
   by Q", whatever generator matrix of the code G was.

   The round, for public codes G0 and G1 = RREF(G0 Q):
     commit     a fresh Q̃, and A = RREF(G0 Q̃)
     challenge  c ∈ {0, 1}
     respond    r = Q̃ when c = 0, r = Q⁻¹ Q̃ when c = 1
     verify     RREF(G_c r) = A
   This is Assay's group-action Σ-protocol (Assay/Sigma/Basic.lean) with the
   action written on the right: there, x₁ = g • x₀, the commitment is h • x₀
   and the response to c = 1 is h g⁻¹. */

export const Q = 7;
const mod = (a) => ((a % Q) + Q) % Q;
/** Inverses in F_7: INV[a] · a = 1 for a ≠ 0. */
export const INV = [0, 1, 4, 5, 2, 3, 6];

/** The reduced row echelon form of a matrix over F_7 (rows of numbers). */
export function rref(matrix) {
  const m = matrix.map((row) => row.map(mod));
  const rows = m.length;
  const cols = rows ? m[0].length : 0;
  let r = 0;
  for (let c = 0; c < cols && r < rows; c += 1) {
    let p = r;
    while (p < rows && m[p][c] === 0) p += 1;
    if (p === rows) continue;
    [m[r], m[p]] = [m[p], m[r]];
    const inv = INV[m[r][c]];
    m[r] = m[r].map((x) => mod(x * inv));
    for (let i = 0; i < rows; i += 1) {
      if (i !== r && m[i][c] !== 0) {
        const f = m[i][c];
        m[i] = m[i].map((x, j) => mod(x - f * m[r][j]));
      }
    }
    r += 1;
  }
  return m;
}

export const sameMatrix = (a, b) => a.length === b.length && a.every((row, i) => row.length === b[i].length && row.every((x, j) => x === b[i][j]));

/** A monomial map of length n: { perm, scale }. */
export function identity(n) {
  return { perm: Array.from({ length: n }, (_, i) => i), scale: new Array(n).fill(1) };
}

/** x Q: entry i of x, times scale[i], lands at position perm[i]. */
export function applyToRow(q, row) {
  const out = new Array(row.length).fill(0);
  for (let i = 0; i < row.length; i += 1) out[q.perm[i]] = mod(row[i] * q.scale[i]);
  return out;
}

export const applyToMatrix = (q, matrix) => matrix.map((row) => applyToRow(q, row));

/** a then b: x ↦ (x a) b. */
export function compose(a, b) {
  return {
    perm: a.perm.map((p) => b.perm[p]),
    scale: a.scale.map((s, i) => mod(s * b.scale[a.perm[i]])),
  };
}

export function inverse(q) {
  const n = q.perm.length;
  const perm = new Array(n);
  const scale = new Array(n);
  for (let i = 0; i < n; i += 1) {
    perm[q.perm[i]] = i;
    scale[q.perm[i]] = INV[q.scale[i]];
  }
  return { perm, scale };
}

/** The code G carried by q, as its canonical generator matrix. */
export const act = (q, g) => rref(applyToMatrix(q, g));

/** Every monomial map of length n: n! (q − 1)^n of them. */
export function allMaps(n) {
  const perms = [];
  const permute = (prefix, rest) => {
    if (rest.length === 0) { perms.push(prefix); return; }
    for (let i = 0; i < rest.length; i += 1) permute([...prefix, rest[i]], [...rest.slice(0, i), ...rest.slice(i + 1)]);
  };
  permute([], Array.from({ length: n }, (_, i) => i));
  const maps = [];
  for (const perm of perms) {
    for (let code = 0; code < (Q - 1) ** n; code += 1) {
      const scale = [];
      for (let i = 0, c = code; i < n; i += 1, c = Math.floor(c / (Q - 1))) scale.push(1 + (c % (Q - 1)));
      maps.push({ perm, scale });
    }
  }
  return maps;
}

/** A uniformly random monomial map; `randomInt(m)` is uniform on 0..m-1. */
export function randomMap(n, randomInt) {
  const perm = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  return { perm, scale: Array.from({ length: n }, () => 1 + randomInt(Q - 1)) };
}

/** The public code of the toy: a 2 × 4 generator matrix over F_7. */
export const G0 = rref([[1, 0, 2, 3], [0, 1, 4, 5]]);

/** An honest prover who knows `secret` with G1 = act(secret, G0). */
export function honestProver(secret, randomInt, g0 = G0) {
  const h = randomMap(g0[0].length, randomInt);
  return {
    commitment: act(h, g0),
    respond: (c) => (c === 0 ? h : compose(inverse(secret), h)),
  };
}

/** A prover who does not know the secret: it bets on a challenge and
    commits so that it can answer that one. Answering the other would take a
    map carrying one public code to the other, which is a secret key. (In a
    toy this small one could be found by trying all 31,104 maps; at real sizes
    that search is the hard problem.) */
export function cheatingProver(g1, bet, randomInt, g0 = G0) {
  const h = randomMap(g0[0].length, randomInt);
  return {
    commitment: act(h, bet === 0 ? g0 : g1),
    respond: () => h,
  };
}

/** The verifier's check. */
export const verify = (g1, commitment, c, response, g0 = G0) => sameMatrix(act(response, c === 0 ? g0 : g1), commitment);
