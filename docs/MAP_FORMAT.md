# Maps

A map draws a scheme, or Assay itself, as a graph of building blocks. Each
block states the goals it is meant to reach, and every goal gets a verdict
from the evidence it cites. A map is one JSON file, `content/maps/<id>.json`,
in the format `assay-web/map@1`. The build checks the map and joins it with
its evidence (`scripts/lib/map.mjs`), and it fails on any contradiction
between them. This document and the checker must agree. The design is in the
plan (`docs/planning/PLAN_2026-12_ASSAY_WEB.md`, §1, §3 and §4).

People write a map. The evidence comes from elsewhere: claims grounded at a
pinned commit (`content/assay.json`, checked by `scripts/ground.mjs`) and
checks this site recomputes (`scripts/lib/checks.mjs`). A map never states a
status. The verdict engine (`scripts/lib/verdict.mjs`) gives the status from
the evidence.

A scheme map is that scheme's page, `schemes/<id>.html`, in place of a
manifest (`scripts/test/fixtures/example-map.json` is an example). The page
leads with pictures (plan §0.1): the [story](#the-story), if the map has one,
then the [anatomy](#the-anatomy), then every block as a card (its kind, icon,
title, purpose and its goals' verdicts) with one fold that holds its picture,
how it works, its goals and evidence, and its connections. The map itself,
"How the blocks fit together", comes after the cards: selecting a box draws
that block's lines, lights its neighbours and shows what it is, with a link
to its card. Without JavaScript every line is drawn and each box is a link to
its card. A page with neither story nor anatomy starts at the cards.

The map of Assay itself, `content/maps/assay.json`, is the how-it-works page.
It is joined with a third source as well: a snapshot of Assay's source and CI
at the pin, `content/derived/assay.json`, written by `scripts/ingest.mjs` and
never edited by hand (see [Derived data](#derived-data)). Its blocks own
modules and files, the edges between them are the imports and workflow calls
the snapshot shows, and some goals are decided by recomputing a layer of
Assay's layering check or by the gates' results in Assay's own CI run.
It may have a story too (how a scheme is checked, in acts); its steps name
parts of Assay where a scheme's name blocks, and it has no anatomy.

## Top level

| Field | Required | Meaning |
| --- | --- | --- |
| `schema` | yes | `"assay-web/map@1"` |
| `id` | yes | `[a-z][a-z0-9-]*`, equal to the file name |
| `title` | yes | The scheme's name, or "How Assay works" |
| `subject` | yes | `"scheme"` or `"assay"` |
| `summary` | yes | The one line above the map, at most 160 characters (markup) |
| `search` | no | `{ title, description }`: what a search result and a link preview show, as plain text. The title is at most 57 characters (the build adds " — Assay"), the description 70 to 160; both name the scheme and neither states a status. Without it the build uses `title` and `summary` |
| `icon` | no | One of the site's icons (`scripts/lib/figures/icons.mjs`), shown on the scheme's card on the home page and in the schemes list, beside a strip of its blocks' icons |
| `scope` | no | One line, shown with the map, on what the cited evidence is about (at most 160 characters) |
| `family`, `standardisation`, `contentStatus`, `order` | for a scheme (`order` optional) | As in a manifest: what the schemes list and home page show |
| `story` | no | The scheme in pictures, shown first on the page (below) |
| `anatomy` | no | What a key and a signature are made of, drawn to scale (below); needs `parameters` |
| `overview` | no | `{ text, figure?, figureCaption? }`, shown closed near the end of the page, for specialists |
| `errata` | no | As in a manifest |
| `specification` | for a scheme | `{ title, version, date, url }`, as in a manifest; `date` may be `YYYY-MM` when only the month is published |
| `sources` | no | Public repositories beyond Assay, as in a manifest, each `{ repository, commit, statusSource? }`; `statusSource` names the source's status table (default `docs/API_SURFACE.md`) |
| `claims` | no | Claims on a source's own theorems, keyed by id, as in a manifest (`source`, `status`, `module`, `declarations`, `statement`); an id may not repeat one of Assay's library |
| `provenance` | yes | `{ author, reviewed? }`, as in a manifest |
| `parameters` | no | The parameter table, as in a manifest; recomputed checks read it |
| `lanes` | yes | `[{ id, title }]`, in drawing order; a title is at most 28 characters |
| `blocks` | yes | The building blocks (below) |
| `edges` | no | How blocks relate (below) |
| `limits` | no | What the map does not claim (text blocks) |
| `derived` | no | The derived snapshot the map is joined with, `content/derived/<derived>.json`; needed by `owns`, `layer` and `gates`. A scheme map joins only its own submission's snapshot (`derived` equal to its id; [`SUBMISSIONS.md`](SUBMISSIONS.md)), and its goals cite no `layer` or `gates` |

## Blocks

```json
{
  "id": "challenge",
  "title": "Fixed-weight challenge",
  "kind": "primitive",
  "lane": "parts",
  "purpose": "Turns a hash into which rounds are opened, and with which key.",
  "status": "outline",
  "context": ["mce-problem"],
  "goals": [
    { "id": "count", "text": "The challenge space has $C(t, w) · (s − 1)^w$ elements.", "establishedBy": ["sparse-challenge"] },
    { "id": "size", "text": "The challenge space has at least $2^λ$ elements.", "check": "challenge-space" }
  ]
}
```

- `kind`: `data`, `algorithm`, `primitive`, `construction`, `problem` or
  `property`; in a map of Assay also `tool` and `library` (a part of its
  library).
- `lane`: one of the map's lanes. `order` (an integer) places the block within
  its lane, as a hint to the layout.
- `title`: the node's label, at most 32 characters, with no word wider than
  a box on a phone (about 14 characters); the build refuses one that is.
- `purpose`: what the block is for, in plain words, at most 140 characters.
  This is the sentence on the block's card (plan §0.1).
- `icon`: optional, one of the site's icons (`scripts/lib/figures/icons.mjs`;
  the gallery page shows them all), drawn beside the title on the card.
- The *How* layer uses the same fields as a manifest's block: `status`
  (`written` or `outline`), `plain`, `precise`, `specRef`, `figure`,
  `interactive`, `concept` and `reviewed`. A written block has `plain`,
  `precise` and `specRef`. The `figure` (with an optional `figureCaption`) is
  the block's picture: it is the first thing in the opened card, so draw the
  mechanism (what goes in, what is done, what comes out), not a decoration.
  The `scene` type suits most blocks, `tree` and `tape` some
  ([`SCHEME_MANIFEST.md`](SCHEME_MANIFEST.md) lists the types).
- `context`: library claims about what the block *is*, such as definitions,
  interfaces and data. They are shown but establish nothing.
- `goals`: what the block is meant to achieve.
  - `text` states the property, in at most 200 characters.
  - `establishedBy` lists the claims that would establish it: Assay's
    library, or the map's own `claims`.
  - `check` names a recomputed check.
  - `refutedBy` lists publications that refute it: `[{ text, date, url }]`.
  - `layer` names a layer of the layering check, recomputed over the
    snapshot's imports (derived data only).
  - `gates` lists steps of the gates, as they ended in the repository's CI
    run at the pin (derived data only).

  A goal with none of these is allowed. Its verdict is *No evidence*.

**No status words.** A `purpose` or a goal's `text` may not say *proved*,
*proven*, *verified*, *machine-checked*, *tested* or *formally checked*. The
status belongs to the verdict, which comes from the evidence.

- `owns` (derived data only): the modules and files the block is made of.
  `Assay.Kat` is one module, `Assay.Kat.*` every module below it, `template/`
  every tracked file under a directory, and `gates/axiom_audit.sh` one file.
  The most specific pattern wins.

## The story

```json
"story": {
  "intro": "FAEST in three acts. Each step is one picture.",
  "acts": [
    { "id": "keys", "title": "Make keys",
      "summary": "The signer picks a secret cipher key, encrypts one random block with it, and publishes the block and its encryption.",
      "steps": [
        { "title": "Draw a key and a block",
          "text": "The signer draws a random key $k$ for the block cipher AES and keeps it secret.",
          "figure": { "type": "scene", "title": "…", "description": "…", "rows": [ … ] },
          "analogy": "A sealed envelope: what is inside is fixed once it is sealed.",
          "exact": ["$k ∈ \\{0,1\\}^λ$ is drawn again until its two lowest bits are not both 1 (§8.1)."],
          "blocks": ["keygen"] } ] } ] }
```

- 1 to 5 acts, each with an `id`, a `title` (at most 24 characters, the
  tab's label), a `summary` (at most 200) and 1 to 6 steps. `title` on the
  story itself replaces the heading "*Scheme* in pictures".
- A step has a `title` (at most 60 characters), a `text` (at most 360) and a
  `figure`, which is required: a story is told in pictures. Keep a figure
  280 pixels wide (the default of `scene`) so it is 1:1 on a phone.
- `analogy` (at most 300 characters) is optional. The page marks it
  "Analogy". Use one only where it is accurate, and give the exact statement
  in `exact` or in the blocks the step names.
- `exact` (text blocks) is the precise statement behind the step, shown
  closed as "Exactly"; the Plain/Precise switch opens it with the others.
- `blocks` lists the blocks that implement the step; the page links them.
- No status words anywhere in a story, as in a goal.

With script the page shows one act at a time behind tabs; without it, and in
print, the acts follow one another. A step's address is
`#story-<act>-<n>`, an act's `#story-<act>`.

## The anatomy

```json
"anatomy": {
  "intro": "Both strings drawn to one scale, so the lengths compare honestly.",
  "unit": "byte",
  "perRow": 512,
  "strings": [
    { "id": "signature", "label": "Signature", "check": "faest-signature-size",
      "parts": [
        { "key": "corrections", "label": "VOLE corrections", "role": "public",
          "text": "$τ − 1$ vectors that make every small VOLE commit to the same bits", "block": "combine" } ] } ] }
```

The page draws every string (1 to 4) as a ribbon, `perRow` units to a row
(each row a line of boxes, one for each part that runs through it; a part too
narrow for its number is numbered on a leader beside the first or last row), for
one parameter set at a time, and lists what each part is. **A map gives no length.**
Each string names a recomputed check that says what its size is made of
(`parts` in `scripts/lib/checks.mjs`; `checkParts(id, table)` returns them),
and the map labels those parts, with the same `key`s in the same order. The
check's `run` is the sum of its parts, and the build compares it with the size
the specification publishes, so a drawing cannot disagree with the table. A
part has a `label` (at most 28 characters), optionally a `text` (at most 200),
a `role` (the figure's colours) and the `block` that produces it.

The page holds the first parameter set's drawing and every set's lengths
(`data-anatomy` on the drawing's frame, a few hundred bytes), not a drawing
per set. With script a chooser draws any other set from those lengths
(`js/anatomy.js`), with the layout the build uses (`js/lib/tape.js`), so the
drawing is the one the build would have made; without script a closed table
gives every part's size for every set. In a story, one legend above the acts
names the colours of every step's figure.

## Edges

```json
{ "from": "forgery", "to": "mce", "type": "reduces-to", "basis": "multikey-canon-bound" }
```

| `type` | Means | Ends on | Needs `basis` or `reading` |
| --- | --- | --- | --- |
| `uses` | an algorithm calls a block | any block | no |
| `instantiates` | a block is an instance of a generic construction | a `construction` | yes |
| `reduces-to` | a property is bounded by a problem | a `problem` | yes |
| `assumes` | a property holds under a problem's hardness | a `problem` | yes |

`basis` is the library claim that the edge rests on, and it must be a result
rather than a definition. `reading: true` instead marks the edge as the
author's reading, and the page says so. An edge cannot have both. `note` is
optional text.

With derived data, a `uses` edge between two blocks that own source must be
one the source shows; every such edge the source shows is drawn whether or
not the map states it, and the block's Connections layer names the imports
behind it.

## Verdicts

Each goal's evidence gets a verdict. The first of these rules that holds
decides it (`scripts/lib/verdict.mjs`; plan §3.2):

1. A published refutation, a failing recomputed check or a failing cited test
   gives **Fails**.
2. A cited claim that Assay's table calls *Proved* gives **Proved**. The
   table's qualifier, such as "(a bound on the one-key problem)", is kept word
   for word.
3. *Proved under assumption* gives **Proved under assumption**, and names the
   assumption. A claim with this status must carry `assumption`.
4. A passing recomputed check gives **Checked: meets**, with its numbers and
   formula.
5. A claim Assay's table calls *Tested*, or a passing test, gives **Tested**.
6. *Statement only* gives **Stated, not proved**.
7. Anything else gives **No evidence**.
8. A failing gate in a repository adds a warning to every verdict that rests
   on that repository's theorems. A theorem whose build failed, or that
   depends on `sorryAx`, is not evidence.

A missing proof is never shown as a failure. A block is summarised as counts
by verdict, such as "1 proved, 1 checked". It never gets a single mark.

## Recomputed checks

| Id | Formula | Columns |
| --- | --- | --- |
| `challenge-space` | C(t, w) · (s − 1)^w ≥ 2^λ, with λ = 128, 192 or 256 for NIST categories 1, 3 and 5; compared exactly | `set`, `category`, `t`, `w`, `s` |
| `faest-signature-size` | FAEST v3 §3.1: τℓ + n_mask · n̄_mult + 4λ + (d_zk − 1)λ + T_open·λ + n_leafcom·λτ + λ + 128 + 32 bits, with d_zk = 7, n_mask = 10, n̄_mult = 8⌈n_mult/8⌉; equal to `sig` bytes | `set`, `lambda`, `tau`, `ell`, `topen`, `nleafcom`, `nmult`, `sig` |
| `sdith-public-key-size` | SDitH v3.0 §4.2: (λ + (n − k))/8 bytes; equal to `pk` | `set`, `lambda`, `codim`, `pk` |
| `sdith-secret-key-size` | SDitH v3.0 §4.2: ⌈(λ + (n − k) + w·Σ(μ_i − 1))/8⌉ bytes, with `mu` written as "4,4,4,3"; equal to `sk` | `set`, `lambda`, `codim`, `w`, `mu`, `sk` |
| `sdith-signature-size` | SDitH v3.0 §4.2: 3λ + (τ − 1)(\|wit\|₂ + (d − 1)λ + λ + B) + (λ + B) + \|wit\|₂ + (d − 1)λ + λT_open + 2λτ + 32 bits, with \|wit\|₂ = 8⌈w·Σ(μ_i − 1)/8⌉ and d the length of μ; equal to `sig` bytes | `set`, `lambda`, `tau`, `w`, `mu`, `b`, `topen`, `sig` |
| `sdith-soundness` | SDitH v3.0 §2.2, §4.1: τκ − log₂ d + w_pow ≥ λ, compared exactly as 2^(τκ + w_pow) ≥ d · 2^λ | `set`, `lambda`, `tau`, `kappa`, `wpow`, `mu` |
| `sdith-consistency` | SDitH v3.0 §2.1: C(τ, 2) · 2^(−(λ+B)) ≤ 2^(−λ), that is C(τ, 2) ≤ 2^B | `set`, `tau`, `b` |
| `faest-public-key-size` | FAEST v3 §8.1: N_st-bits/8 + β·N_st-bits/8 bytes (N_st-bits = 128, β = ⌈λ/128⌉ for FAEST; N_st-bits = λ, β = 1 for FAEST-EM); equal to `pk` | `set`, `variant`, `lambda`, `pk` |
| `lms-chain-count` | RFC 8554 Appendix B: u = ⌈8n/w⌉, v = ⌈(⌊log₂((2^w − 1)u)⌋ + 1)/w⌉; u + v equal to `p` | `set`, `n`, `w`, `p` |
| `lms-public-key-size` | RFC 8554 §5.3, §6.1: 4 + 8 + 16 + n bytes (the HSS format); equal to `pk` | `set`, `n`, `pk` |
| `lms-signature-size` | RFC 8554 §4.5, §5.4, §6.2 with one level: 16 + n(p + 1) + n·h bytes; equal to `sig` | `set`, `n`, `p`, `h`, `sig` |
| `lms-two-level-signature-size` | RFC 8554 §5.3, §5.4, §6.2 with a lower tree of height 10: 4 + S(h) + (24 + n) + S(10) bytes, with S(h) = 12 + n(p + 1) + n·h; equal to `sig2` | `set`, `n`, `p`, `h`, `sig2` |
| `slhdsa-public-key-size` | FIPS 205 §9.1: 2n bytes; equal to `pk` | `set`, `n`, `pk` |
| `slhdsa-secret-key-size` | FIPS 205 §9.1: 4n bytes; equal to `sk` | `set`, `n`, `sk` |
| `slhdsa-signature-size` | FIPS 205 §7, §8, §9.2: n(1 + k(1 + a) + h + d(2n + 3)) bytes; equal to `sig` | `set`, `n`, `h`, `d`, `a`, `k`, `sig` |
| `slhdsa-digest-size` | FIPS 205 §9.2: ⌈ka/8⌉ + ⌈(h − h/d)/8⌉ + ⌈h/(8d)⌉ bytes; equal to `m` | `set`, `h`, `d`, `a`, `k`, `m` |
| `uov-public-key-size` | UOV v3.0 §3.3: 16 + m · m(m + 1)/2 · log₂(q)/8 bytes (the compressed key); equal to `cpk` | `set`, `n`, `m`, `q`, `cpk` |
| `uov-expanded-public-key-size` | UOV v3.0 §3.3: m · n(n + 1)/2 · log₂(q)/8 bytes; equal to `epk` | `set`, `n`, `m`, `q`, `epk` |
| `uov-expanded-secret-key-size` | UOV v3.0 §3.3: 32 + (vm + m · v(v + 1)/2 + m²v) · log₂(q)/8 bytes, v = n − m; equal to `esk` | `set`, `n`, `m`, `q`, `esk` |
| `uov-signature-size` | UOV v3.0 §3.3: n · log₂(q)/8 + 16 bytes; equal to `sig` | `set`, `n`, `m`, `q`, `sig` |
| `mayo-public-key-size` | MAYO round 3 §2.1.1: 16 + m · o(o + 1)/4 bytes; equal to `pk` | `set`, `n`, `m`, `o`, `k`, `salt`, `pk` |
| `mayo-signature-size` | MAYO round 3 §2.1.1: ⌈nk/2⌉ + `salt` bytes; equal to `sig` | `set`, `n`, `m`, `o`, `k`, `salt`, `sig` |
| `mayo-shape` | MAYO round 3 §2.1.1: ko ≥ m, k(k + 1)/2 ≤ m, n − o ≥ m and k < n − o | `set`, `n`, `m`, `o`, `k`, `salt` |

A size check may also give `parts(row)`: the pieces its size is the sum of,
each `{ key, bits }`, in the order they are encoded. The anatomy draws them.
All the size checks do (public keys, the private keys of SDitH and SLH-DSA,
and signatures); their parts are tested against the specifications' tables
(`checks.test.mjs`). A size that the formula rounds up to whole bytes counts
the padding with its last field.

A check may give `display`, how its value is written on the page (the
challenge space as a power of two); otherwise the value is shown as it is.

To add a check, give it an entry in `CHECKS` (`scripts/lib/checks.mjs`) and
tests that confirm it against an independent count (`scripts/test/checks.test.mjs`).

## Derived data

`node scripts/ingest.mjs` reads Assay at the commit `content/assay.json` pins
and writes `content/derived/assay.json` (`assay-web/derived@1`):

| Field | From |
| --- | --- |
| `modules` | every `.lean` file under `Assay/` and `Assay.lean`: name, path, imports, the docstring's heading and first paragraph, how many declarations it has |
| `files` | the tracked files under `template/`, `gates/`, `differential/` and `.github/workflows/`: Lean imports, the repository's own workflows a workflow calls, a workflow's `test-command`, each file's leading comment |
| `layers` | `scripts/check_layering.sh`: each layer's name, the pattern its imports must match, the paths it covers |
| `gates` | the steps of `.github/workflows/assay-gates.yml`, and how each ended in Assay's CI run at the commit (the public GitHub API) |
| `contract` | the scheme contract of `template/docs/PLAN.md` |

Lean is read as text, as grounding reads it. Nothing reads a proof, so an
edge means "imports", never "uses in a proof".

How the join reads it:

- **Ownership.** Every module that declares something belongs to a block. An
  import file (one that declares nothing) only groups modules: it may stay
  unowned, and its imports are not dependencies.
- **Edges.** An import from a module or file of one block into one of
  another, or a workflow call, is a `uses` edge between them.
- **Layers.** A goal's `layer` recomputes that layer as `grep -E` applies the
  script's pattern: every import of every file it covers must match. A broken
  layer makes the goal **Fails**, with the offending imports.
- **Gates.** A goal's `gates` are test evidence: a step that passed gives
  **Tested**, one that failed gives **Fails**. A step that was skipped or did
  not run is no evidence, and citing it is an error. Any step that failed at
  the pin also warns every theorem verdict on the map (rule 8).

CI runs `ingest.mjs --check`, which fails when the snapshot is not what
Assay's source and CI say at the pin.

### A submitted scheme repository

A scheme map joins the snapshot of its submission
([`SUBMISSIONS.md`](SUBMISSIONS.md)): `content/derived/<id>.json`, written by
`node scripts/submissions.mjs --write` from the repository and commit that
`content/submissions/<id>.json` names (`assay-web/scheme-derived@1`, the
scheme ingest's snapshot). The join reads its modules, their imports and how
many declarations each has, as for Assay: ownership and edges work the same
way, and a block shows its modules with their titles (links in a title are
shown as text). The snapshot has no other files, layers or gates to cite, so
a scheme map's goals cite claims and recomputed checks only. CI runs
`submissions.mjs --check`.

## What the join refuses

The join refuses a map when any of these holds:

- a goal, a context entry or an edge cites a claim that does not exist, or that
  `ground.mjs --write` has not grounded;
- a goal is established by a definition, an interface or data;
- a goal or a purpose contains a status word;
- any text still says `To write:` (what `scripts/draft-map.mjs` leaves for
  the author);
- a goal names an unknown check, or one whose columns the parameter table lacks;
- an edge ends on a block of the wrong kind for its type;
- an `instantiates`, `reduces-to` or `assumes` edge has neither a basis nor a
  reading;
- an edge is duplicated or ends nowhere;
- a block's id is one the page itself uses (`overview`, `parameters`,
  `limits`, `map`, `blocks`, `story`, `anatomy` and the others in
  `RESERVED_IDS`), begins one of them, or lies in a namespace the page makes
  ids in (`large-`, `wide-`, `narrow-` for the arrow markers,
  `overview-figure-`, `story-`, `anatomy-`, `lane-`, `map-`);
- a block's `icon`, or the map's own, is not one of the site's;
- a story has a step without a figure, a step naming a block the map does not
  have, a status word, two acts with one id, or a text past its budget;
- an anatomy names a check that gives no parts, labels other parts than the
  check's or in another order, has a part that is not a whole number of
  units, or names a block the map does not have;
- a text goes past its budget;
- with derived data: a pattern that matches nothing, a module or file two
  blocks own equally, a module that declares something and no block owns, a
  `uses` edge between owning blocks the source does not show (unless it is a
  reading), a layer or gate step that does not exist, a gate step that did not
  run, or a snapshot of another commit than the pin;
- for a scheme map: a snapshot without a submission, of another repository
  or commit than the submission's, or of Assay; a goal citing a layer or
  gates.

`scripts/test/map.test.mjs`, `scripts/test/map-derived.test.mjs` and
`scripts/test/submission.test.mjs` have one
test for each of these.
