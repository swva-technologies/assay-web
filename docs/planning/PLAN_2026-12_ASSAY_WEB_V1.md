# Plan: assay-web, from boilerplate to the full app

Status: proposed, 2026-12-15. Owner: Adam. This plan starts from the
boilerplate in the first pull request and ends with a public site that
explains each scheme Assay covers, block by block, explains Assay itself
with working examples, and accepts scheme pages submitted by their authors.

## 0. Summary

| # | Workstream | Delivers | Depends on |
| --- | --- | --- | --- |
| W0 | Foundations and deployment | Hosting, domain, 404, cache busting, branch protection | — |
| W1 | Diagram and figure toolkit | More declarative figure types, a figure gallery, exact text measurement | — |
| W2 | Correctness tooling | Status cross-check against Assay's API table, pin-bump checks, review records | — |
| W3 | Shared concepts | One page per reusable idea (group actions, Fiat–Shamir, seed trees, VOLE, QuickSilver, binary fields, syndrome decoding), each with an interactive figure | W1 |
| W4 | Assay explainer | `how-it-works` complete: a live NIST harness, `.rsp` anatomy, gates, library layering, reductions, security-level check | W1, W2 |
| W5 | LESS complete | Every block written, figured, cited and reviewed | W1, W3 |
| W6 | Scheme submissions | Frozen manifest format, validator CLI, PR flow, review and trust model, renderer hardening | W2 |
| W7 | SDitH and FAEST complete | As W5, for the third-round specifications | W3, W5 |
| W8 | Accessibility and quality | Screen-reader and keyboard audit, layout-shift and weight budgets, print | W3–W7 |
| W9 | Release | Author review, public launch, maintenance routine | all |

Milestones: **M1** (W0, W1, W2) a deployed site whose tooling makes wrong
citations fail CI; **M2** (W3, W4) Assay explained, with its shared ideas;
**M3** (W5, W6) one complete scheme and an open submission path; **M4** (W7,
W8) all three schemes; **M5** (W9) launch.

## 1. Starting point

The first pull request delivers:

- a static site with no runtime dependencies, a CSP of `default-src 'none'`
  with Trusted Types and no inline code, light and dark themes, a
  Plain/Precise reading switch, and pages that work without JavaScript;
- scheme pages built from JSON manifests (`content/schemes/*.json`) through an
  escaping text markup and a declarative diagram renderer;
- `content/assay.json`: the pinned Assay commit and 32 cited declarations,
  grounded by `scripts/ground.mjs` (namespace-aware lookup at the pinned
  commit, by anonymous clone, so only public code can be cited);
- pages: overview, how Assay works (text, no interactive figures yet), the
  schemes index, LESS (worked example: overview figure, parameter table with a
  recomputed challenge-space column, nine blocks, the interactive seed tree),
  SDitH and FAEST (outlines from their version 3.0 specifications);
- 50 unit tests, a browser probe (two widths, two themes, no-JS, behaviour),
  and CI running all of it.

## 2. Principles

1. **Correct before complete.** A block marked *Outline* is better than a
   wrong *written* one. Every technical sentence traces to the specification
   section it paraphrases (`specRef`) or to a cited declaration.
2. **Assay's status vocabulary, never stronger.** Proved, Proved under
   assumption, Tested, Interface, Definition, Statement only, as Assay's
   `docs/API_SURFACE.md` gives them; security statements name their
   assumption; worst-case reductions are never presented as evidence of
   average-case hardness.
3. **Published sources only.** Nothing about schemes kept in private
   repositories: no names, links, descriptions or results. A result appears
   once the code that proves it is public. The site test enforces the naming
   rule; grounding enforces public sources.
4. **Dependency-minimized.** No runtime dependency, CDN, font host or
   analytics. Build tooling is Node's standard library. Test-time downloads
   (Playwright) stay out of the repository.
5. **Two audiences, one page.** Plain text a non-specialist can follow, and a
   precise layer an expert can check against the specification.
6. **Safe by construction.** Content is data; the site's own code is the only
   code that runs.

## 3. How correctness is checked

Each content change passes four gates; the first two are mechanical.

| Gate | What it catches | How |
| --- | --- | --- |
| Grounding | A cited declaration that does not exist at the pinned commit, or lives in a private repository | `scripts/ground.mjs` in CI |
| Status cross-check (W2) | A status chip stronger than Assay's own table, or a headline that changed under the pin | parse `docs/API_SURFACE.md` at the pinned commit; compare per declaration |
| Specification review | A paraphrase that misstates the specification | reviewer reads each block against its `specRef`; checklist in W2 |
| Expert review | Subtle errors (sign conventions, which side an action is on, what a bound bounds) | Adam reviews every *written* block before it ships; scheme authors invited at W9 |

Numbers are recomputed, not typed, wherever possible: the LESS challenge-space
column is checked by `site.test.mjs`; parameter sizes in W5 and W7 get the same
treatment (sizes from the formulas in the specifications, compared with their
tables).

The review checklist for a block (W2 makes it a PR template):

- every sentence of *Precisely* matches the cited section of the
  specification version named on the page;
- notation is the specification's, or the difference is stated;
- each claim's statement says no more than the theorem: its hypotheses, the
  problem it bounds by, the model (random oracle, ideal VOLE);
- where the specification, the reference code and Assay's model disagree,
  the page says which one it follows;
- the plain text is true, only less detailed.

## 4. Workstreams

### W0. Foundations and deployment

- Decide the host and domain (GitHub Pages from `main`, root folder; a custom
  domain or `swva-technologies.github.io/assay-web`). Add `CNAME` if a domain.
- A 404 page that works at any depth (links resolved against the site root
  the build knows), and `sitemap.xml` generated by the build.
- Cache busting: the build appends a content hash to CSS and JS URLs
  (`css/assay.css?v=<hash>`), so a deploy never pairs new HTML with stale
  assets.
- Branch protection on `main` requiring CI; CODEOWNERS for `content/`,
  `scripts/lib/` and `js/`.
- Social metadata (title, description, a static preview image) with no
  third-party tags.

Done when: the site is live at its final URL, every page is reachable from the
sitemap, and a stale-asset deploy cannot happen.

Status (2026-12-16): built in the W0 pull request: `content/site.json`, the
404 page, `sitemap.xml` and `robots.txt`, version stamps on every asset URL
and import specifier (`scripts/lib/assets.mjs`), Open Graph metadata and
`social.png`, CODEOWNERS, `scripts/serve.mjs`, and `.github/workflows/pages.yml`.
Left to repository settings: Pages source *GitHub Actions*, and branch
protection on `main` requiring the CI check.

### W1. Diagram and figure toolkit

The renderer has one figure type (`flow`). Explanations need more, all
declarative and all checked:

- `sequence`: two or three lanes of messages in time order (protocol rounds);
- `matrix`: a grid of cells with roles, highlighted rows or columns, brackets
  (generator matrices, systematic form, parity checks);
- `bits`: a bit or byte string with labelled fields (encodings, `.rsp`
  fields, a regular vector's blocks);
- `tree`: a binary tree with node states (complete and truncated);
- `stack`: layered boxes with allowed imports (the library's layering).

Also: a figure gallery page for authors that renders every type in both
themes; a legend generated from the roles a figure uses; exact text checks in
the browser probe for every figure type (the build's width estimate stays as
the fast first check).

Done when: each type has a gallery entry, unit tests for its checks and
escaping, and probe coverage.

Status (2026-12-16): built in the W1 pull request. The five types are laid out
from their content (only `flow` takes coordinates), every figure is drawn at
1:1 and scrolls rather than shrinks, the legend under each figure names the
roles it uses, the gallery is `figures.html`, and the probe measures every
diagram's text against its box and the drawing and checks no two labels
overlap.

### W2. Correctness tooling

- **Status cross-check**: parse the API table of Assay at the pinned commit;
  fail when a cited declaration's status there is weaker than the chip, or is
  missing from the table and not marked as supporting.
- **Pin-bump check**: a scheduled workflow that reports (as an issue, never a
  push) when Assay's main has moved and which cited declarations changed
  statement, status or location between the pin and main.
- **Review records**: `provenance.reviewed` per page and per block
  (`reviewedAt` commit of the manifest), shown on the page; a PR template with
  the checklist of section 3.
- **Errata**: a page section and a changelog for corrections after review.

Done when: a deliberately overstated chip and a renamed declaration each fail
CI, and the scheduled check produces a readable report.

Status (2026-12-16): built in the W2 pull request. `ground.mjs` cross-checks
every Assay chip against the API table and records the table's wording, which
pages show; `pin-report.yml` files the weekly report as an issue;
`reviewed` records name the commit read and `check-reviews.mjs` fails when the
text changed since; `errata` and the pull-request checklist are in place. The
first run found two claims whose chip called a definition (`mceGenerable`,
`cipherOwfGenerable`) proved; they now list it under `definitions`.

### W3. Shared concepts

Ideas used by several schemes get one page each, and scheme blocks link to
them instead of repeating them. Each concept page has a plain and a precise
layer, cited Assay results, and an interactive figure whose logic is in
`js/lib/` with unit tests:

| Concept | Interactive figure | Test oracle |
| --- | --- | --- |
| Group actions and the identification round | A toy round on a small monomial action over `F_7`, with RREF canonical forms: commit, challenge, respond, verify, and a cheating prover caught half the time | completeness and special soundness checked exhaustively on the toy |
| Fiat–Shamir and fixed-weight challenges | Hash-to-challenge, changing one message bit; counting `C(t, w) · n^w` | exact counts |
| Seed trees | Done; add truncated trees (merged full subtrees when `t` is not a power of two) | Assay's three facts on every leaf set |
| VOLE from seeds | Leaves, a hidden leaf `δ`, the prover's `u, v` and the verifier's `q = v − δ·u` over small fields | the correlation identity on every `δ` |
| QuickSilver | A degree-`d` check at a hidden `Δ` over a small prime field: a false claim passes for at most `d` values | count over the whole field |
| Binary fields | `F_{2^8}` multiplication step by step: carry-less product, reduction | FIPS 197's `{57}·{83} = {c1}` and the whole multiplication table against a slow reference |
| Syndrome decoding | A small `H`, a regular `x`, `y = Hx`; why regular vectors are a `m^w / C(wm, w)` fraction | exact counts |

Schema change: a block may name a `concept` it builds on (manifest format
`@1.1`, backward compatible).

Status (2026-12-16): the first W3 pull request builds the concept pages
(`content/concepts/`, format `assay-web/concept@1`, documented in
`docs/DEVELOPMENT.md`), manifest format 1.1 with `concept`, and four concepts:
group actions (toy round over `F_7`, checked exhaustively), Fiat–Shamir and
fixed-weight challenges (SHA-3 in the browser, tested against Node's; exact
counts), seed trees (now with truncated trees, Assay's three facts on every
leaf set up to 12 rounds) and binary fields (FIPS 197's examples and the whole
table). VOLE from seeds, QuickSilver and syndrome decoding follow in a second
pull request.

### W4. Assay explainer

Complete `how-it-works.html`, and add a reductions page:

- **The NIST harness, live**: an AES-256 CTR-DRBG in the browser reproducing
  the seeds and messages of `PQCgenKAT_sign`, test by test (pure JS, unit
  tested against the published test 0 of the NIST files; no `.rsp` file is
  downloaded at run time).
- **`.rsp` anatomy**: one record, field by field, with the runner check that
  covers each field.
- **Differential testing**: the model and the C driver side by side; the
  tamper cases as a gallery.
- **Gates** and **library layering** as figures (`stack` type), generated from
  data that names its source file in Assay.
- **Security-level check**: enter a bound's terms (`count / space`), see the
  per-term bits and whether it meets a category, mirroring
  `Assay.SecurityLevel.Bound.Meets`.
- **Reductions page**: graph isomorphism to codes and to tensors, uniform
  projections and why encoders chosen on isomorphism classes are excluded,
  with the limits stated first.

Done when: every section has a figure, every claim is grounded and
cross-checked, and Adam has reviewed the page.

### W5. LESS complete

- Verify every block against the round-2 specification (version 2.0) section
  by section, and record the review.
- Add the public-key and signature sizes, recomputed from the encoding
  formulas and compared with the specification's table.
- Figures per block: generator matrix and RREF (`matrix`), a monomial map
  acting on columns, the canonical form `CF(A)` and its failure case, the
  coset-representative response, truncated seed trees.
- Link blocks to W3 concepts; keep LESS-specific detail on the LESS page.
- Keep the round-2 caveat (not advanced to round 3) prominent.

Done when: every block is *written*, has a figure, is reviewed, and the page's
`contentStatus` is `complete`.

### W6. Scheme submissions

Scheme authors submit a manifest; the site publishes a reviewed page.

**Format.** Freeze `assay-web/scheme@1` (with W3's `@1.1`): publish a JSON
Schema generated from `scripts/lib/schema.mjs`, so editors can validate as
authors type, and version every change (`@2` only for breaking changes, with a
migration script and a deprecation period).

**Validation.** `node scripts/validate-manifest.mjs <file>`: schema checks,
markup and link checks, figure checks, grounding of the manifest's own
sources, and a rendered preview written to a scratch directory. The same
checks run in CI on the PR.

**Safe rendering.** Already structural: text through the markup, figures
through the renderer, interactive figures from a fixed table. Harden it:

- size limits (manifest ≤ 256 KB, ≤ 40 blocks, ≤ 80 boxes per figure, string
  lengths) so a manifest cannot make a page unusable;
- bidirectional override and invisible format characters are already refused
  in text (they can make displayed text differ from what a reviewer reads in
  the diff); extend the refusal to every string field, figure labels included;
- a property-based fuzz test of the markup and the figure renderer (random
  strings and specs must produce markup with no element or attribute outside
  an allowlist);
- links: `https` only, shown with their host in the precise layer of
  citations; no images from manifests (a later format may allow SVG figures
  only through a sanitizer with a strict allowlist, if ever).

**Trust and review model.**

- Submissions arrive as pull requests that add or change one manifest. CI runs
  on `pull_request` (never `pull_request_target`), with no secrets.
- Sources must be public repositories at fixed commits; grounding clones them
  anonymously. A submission cannot cite private work.
- CODEOWNERS makes a maintainer's review mandatory for `content/schemes/`.
  Only a maintainer sets `provenance.reviewed`; CI fails a PR that changes
  `reviewed` unless it is from a maintainer.
- Review follows the section 3 checklist; a page states who wrote it and who
  reviewed it, and the review stays attached to the manifest commit it read.
- Updates by the scheme's authors keep their authorship; a substantive change
  clears `reviewed` until re-reviewed.
- Corrections and takedown: an issue template for errors; a page can be
  unpublished by setting it to draft (`contentStatus: "draft"`, not built).

**Scheme repositories built on Assay's template.** A scheme repository made
from Assay's template has a fixed layout (headline statements, an API table).
Add an optional generator that drafts a manifest's claims from that layout,
so authors start from grounded citations; the prose stays theirs.

**Decision for Adam**: manifests live here (reviewed by PR, as above) or in
each scheme repository (fetched at a pinned commit by a sync job, as the seLe4n
site does with its upstream). Recommended: here, at least until there are
several external submitters; it keeps review in one place.

Done when: an external contributor can go from the documentation to a merged,
reviewed page without help, and the fuzz test and the limits are in CI.

### W7. SDitH and FAEST complete

As W5, against the version 3.0 specifications (August/September 2026):

- SDitH: regular SD over `F_2`, the systematic `H = (H′ | I)`, the tensor
  arithmetisation and its degree, the one-tree commitment with Gray-code
  walks, the 7-round proof, the consistency check, parameter tables
  recomputed and compared; Assay's SD-to-RSD reductions with the exact
  collision term against the specification's heuristic factor.
- FAEST: AES and Rijndael-EM as one-way functions per level, the S-box as
  field inversion, the degree-7 constraints of version 3.0, VOLEHash, grinding
  and opening limits, the IV change, parameter tables recomputed and compared.
- Both: say plainly that Assay's VOLE results are in the ideal-VOLE model and
  do not model commitment binding.

### W8. Accessibility and quality

- Manual passes with VoiceOver and NVDA on every page and every interactive
  figure; keyboard-only pass; zoom to 400 %.
- Probe additions: first-paint layout shift under 0.02 (as the seLe4n site
  measures), forced-colours screenshots, a page-weight budget (HTML + CSS + JS
  per page) that CI enforces.
- Print stylesheet check: precise layers expanded, figures fit the page.
- Translation: out of scope for launch; if wanted later, reuse the seLe4n
  site's locale design (one sanitizer, locale files checked for parity).

### W9. Release

- Invite each scheme's authors to review their page before launch.
- Launch checklist: every page *complete* or explicitly *outline*, every claim
  cross-checked, every statement reviewed, external links live.
- Maintenance: the W2 pin-bump report weekly; specification updates tracked
  per scheme (a new version is a new review).

## 5. Risks

| Risk | Mitigation |
| --- | --- |
| A paraphrase misstates a specification | `specRef` on every precise layer, the review checklist, author review |
| A chip overstates Assay's result | W2 cross-check against Assay's table; statements name assumptions |
| Assay renames or moves a declaration | grounding fails at the pin; W2 report before a bump |
| Private work leaks into a page | naming test, public-only grounding, review |
| A submitted manifest attacks readers or reviewers | data-only format, escaping renderer, size limits, bidi refusal, fuzz test, no secrets in CI |
| Specifications change (round 3 revisions) | pages name the version they follow; a new version is a new review |
| Diagrams unreadable on phones | figures scroll rather than shrink; probe measures text in boxes |

## 6. Decisions needed

1. Domain and hosting (W0). Decided 2026-12-16: GitHub Pages at
   `https://swva-technologies.github.io/assay-web/`, deployed by a workflow
   after CI passes.
2. Where manifests live (W6): here (recommended) or in scheme repositories.
3. Who besides Adam may review and set `reviewed`.
4. Whether to add schemes Assay's public library does not yet cover (for
   example other third-round candidates), as outlines without claims, or
   only schemes it covers.
5. Whether LESS stays in the main list after round 3, or moves to an
   "earlier candidates" section.
