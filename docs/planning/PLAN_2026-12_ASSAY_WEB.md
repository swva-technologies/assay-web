# Plan: assay-web as a map of schemes and of Assay

Status: proposed, 2026-12-16. Owner: Adam. Version 2: it replaces the
workstreams W3 to W9 of the first plan
([`PLAN_2026-12_ASSAY_WEB_V1.md`](PLAN_2026-12_ASSAY_WEB_V1.md)), whose
W0 to W2 and the first part of W3 are merged and are reused here (§8).

## 0. What changes, and why

Adam's direction (2026-12-16): the site should be about **seeing**, not reading.

1. **Each scheme is a map of its mathematical building blocks.** It is not a
   page of sections. The reader sees the whole scheme at once and can focus on
   any block. A focused block shows what the block is meant to achieve, how it
   does it, why that should work, and whether anything shows that it does. It
   says so when nothing shows it, or when something shows it does not.
2. **Assay itself is shown the same way.** Its parts (the harness, the gates,
   the generic theorems, the layers) form a map. Following a scheme through
   that map shows how Assay checks it.
3. **The overlays are made by a program, not by hand.** A scheme author
   submits a reference specification built on Assay's template. The pipeline
   reads the author's repository at a pinned commit and derives everything it
   can: the blocks' code, their dependencies, every theorem with its status and
   assumptions, the tests and the contract items. It then lays that evidence
   over the map and writes a feedback report for the author. People write
   only what no program can know: what a block is for, in words.

4. **Every page starts small, and the reader goes deeper** (Adam,
   2026-12-16). Each page, and each tab or panel within a page, opens on a
   starting state that is visually concise yet still says what it shows. The
   reader drills down from there: site, scheme, block, layer, evidence. Nothing
   below the starting state is lost; it is one deliberate step away (§1.0).

The standing rules do not change: correct before complete, Assay's status
vocabulary and never a stronger word, published sources only, no runtime
dependencies, strict CSP, mobile first, accessible, Codex review before a pull
request is called ready.

## 0.1 The picture-led redesign (2026-12-27)

Adam asked for a redesign: the site was not focused enough on visually
descriptive presentations of the schemes and their building blocks, it has to
work for a lay reader as well as for an expert, and it has to be designed for a
phone first. This section says what changed; where it differs from §1.0 and
§6 below, this section is the current design.

- **Pictures lead, the map follows.** A scheme page reads: the scheme in
  pictures (a *story* of acts, usually make keys, sign and verify, each a few
  steps with one figure a step), what a key and a signature are made of (an
  *anatomy*, drawn to one scale for every parameter set), the building blocks
  as cards, then the map of how the blocks fit, then the overview for
  specialists, the parameter table and the limits. The map is no longer the
  way into the blocks: every card shows from the start, and the map draws one
  block's lines at a time (the selected block's, or the box under the pointer
  or the keyboard), so its starting view has no crossing lines. Selecting a
  box stays on the map and shows, under it, what the block is and the link to
  its card. Without JavaScript every line is drawn and each box links to its
  card.
- **A card per block.** A card shows the block's kind, an icon, its title,
  its one sentence and its goals' verdicts, as the verdict engine gives them.
  One fold, "How it works", holds the rest in reading order: the block's
  picture, the plain text, the precise text (a second fold, which the
  Plain/Precise switch opens), what Assay proves or checks about it, what it
  is made of, and its connections. A link to anything inside a card opens the
  card. The budget of §1.0 for a block's sentence, two lines on a desktop,
  was for a panel as wide as the page; cards sit two to a row from 52rem, so
  the probe now allows three lines.
- **For a lay reader.** "Start here" explains a signature, post-quantum, the
  three ideas the schemes share and the verdict words in five pictures, and
  is the first entry of the navigation. An analogy is allowed where it is
  accurate, is marked "Analogy" on the page, and never replaces the exact
  statement, which is one tap away ("Exactly"). The format refuses a status
  word in a story, as it does in a goal.
- **Phone first.** Every new figure type is 280 pixels wide by default and is
  drawn at 1:1. The header is the logo, the navigation and the theme switch, in
  one row at every width; the reading level sits on the pages that have two
  levels. (The theme switch was first put in the footer; it moved to the
  header, where readers look for it.)
- **Nothing is typed that can be computed.** The anatomy's lengths come from
  the parts of the size checks (`checkParts` in `scripts/lib/checks.mjs`),
  which the build also checks against the specification's published sizes; a
  map only labels the parts.
- **Done in the first phase:** the design system, FAEST as the exemplar
  (story, anatomy, a figure for each of its 16 blocks), the home page and
  "Start here".
- **Done in the second phase:** SDitH to the same standard (a story in three
  acts, its two keys and a signature drawn from the parts of its three size
  checks for all twelve parameter sets, a figure for each of its 16 blocks);
  the page of Assay (a story of how a scheme is checked, in four acts, and a
  figure for each of its 11 parts); the concept pages (jump links, numbered
  section cards, a one-sentence lead and a figure for each of the 17
  sections, long paragraphs split at sentence boundaries with no sentence
  changed, the interactive figures kept); and icons on the cards and tables
  of the home page, the schemes list and the concepts list.
- **Done in the third phase:** page weight (a page draws each icon and
  arrowhead once and refers to it; an anatomy is drawn for one parameter set
  and redrawn by script from the lengths the page carries; a story has one
  key for its colours; budgets for each kind of page and for the stylesheet
  in `scripts/test/weight.test.mjs`); polish (the Plain/Precise switch in the
  page head, above the story; a ribbon drawn as rows of boxes, with narrow
  parts numbered on leaders; small trees, vectors and matrices that fit a
  320-pixel phone; the schemes table as cards on a phone; an open card no
  longer leaves a gap beside the card before it); and a read of every new
  figure and sentence against the specifications and Assay's source, with
  the figures that said more than their source redrawn to say less.
- **Still open:** the owner's review. None of the new text is recorded as
  reviewed. On a slow phone the first layout of a scheme page is still one
  task of about 60 ms at four times CPU slowdown; it does not depend on the
  page's length.

## 1. The product

### 1.0 Starting states and drilling down

Each surface has a defined starting state, and the probe checks it (§6):

| Surface | Starting state | One step deeper |
|---------|----------------|-----------------|
| Home | One sentence on what the site is, then one card per scheme and one for Assay: name, one-line summary, the map in miniature, a count of blocks by verdict | A scheme's map, or the Assay map |
| Scheme map | The whole map fitting the screen's width at the lane level: block names, kinds and verdict glyphs, no prose; one line above it saying what the scheme is and its round status | Focus a block |
| Focused block | The block's neighbourhood and a panel showing only the Purpose line and the verdict in one sentence | Open How, Goal, Evidence or Verdict |
| A layer | A summary line (for Evidence: "3 theorems proved, 1 under assumption, KATs pass") | The full list, each item linking to its declaration |
| Assay map | The pipeline in five steps, one line each | A step's parts, then a part's declarations |
| Author report | One line per contract item and a count of verdicts | The item's evidence and what is missing |
| Concept page | Summary and the figure in its default state | Precise sections, then sources |

Rules for the starting state:

- **Concise** means a fixed budget: the starting view of a map shows no
  paragraph; a panel's starting view is at most two lines of prose; a card is
  at most one line. The budgets are numbers in the probe, not taste.
- **Descriptive** means the starting state alone answers "what is this and
  what does it claim": every node has a name and a kind, every verdict is
  in words as well as a glyph, and the page title and the line above the map
  say which scheme, which version of its specification and which Assay commit.
- **Drilling down is always one visible control away**, never hidden behind
  a hover, and always reversible (Escape, the back button, a breadcrumb).
  Each depth has a URL, so a deep state can be linked and the back button
  climbs back up.
- **Without JavaScript** the same order holds: the summary first, then
  `<details>` elements, closed, for each deeper level.

### 1.1 The scheme map

One page per scheme: a graph whose nodes are building blocks and whose edges
say how blocks use each other.

- **Nodes** are blocks: parameter sets, key generation, the commitment, the
  challenge, the response, the hash, the seed tree, the hard problem, the
  security bound, and so on. A node shows its name, its kind (data,
  algorithm, primitive, problem, property) and a verdict summary (§3) in
  words and a glyph; colour only repeats them.
- **Edges** are typed: *uses* (an algorithm calls another), *instantiates*
  (a scheme block is an instance of a generic Assay construction), *reduces
  to* (a security property is bounded by a problem), *assumes* (a property
  holds under a named assumption). Each edge type has its own line style and a
  legend entry, and edges are never drawn by colour alone.
- **Lanes**: the three algorithms (key generation, signing, verification) run
  left to right. The blocks they use sit below them. The security argument
  sits at the bottom, from the forgery bound down to the problems it reduces
  to. The layout is computed at build time, deterministically (§6), and drawn
  as SVG at 1:1. On a narrow screen it scrolls rather than shrinking.

**Focus.** Selecting a block (click, tap, keyboard, or a `#block` link)
lights the block and its neighbours. Their edges stay lit, and the rest of
the map loses only its outlines, never its text's contrast. (R2 dropped the
zoom: changing the `viewBox` would draw labels below or above 1:1.) A panel
opens with five layers, each closed or open
as the Plain/Precise switch says:

1. **Purpose**: what the block is for, in plain words (human-written).
2. **How**: the precise construction, traced to the specification section
   (human-written, checked by review). If the block has an interactive
   figure (the concept figures of the first W3), it is here.
3. **Goal**: the property the block is meant to provide, as a statement
   (for example "the cover reveals exactly the revealed leaves", or "the
   challenge space has at least 2^λ elements").
4. **Evidence**: every theorem, test and check that bears on the goal, with
   its status, its assumptions and a link to the declaration at the pinned
   commit. This layer is entirely derived (§2, §5).
5. **Verdict**: what the evidence establishes about the goal, in Assay's
   vocabulary, with whatever it leaves open (§3).

Without JavaScript the same page shows the static map, then each block's
layers in order, as the pages do now. A text outline of the graph (blocks,
then edges as sentences) is the map's text alternative.

### 1.2 The Assay map

How Assay works, as a map of the same kind and with the same focus
behaviour:

- **The pipeline**: specification, reference code and known-answer files on
  one side; the Lean model in the middle; three checks (known-answer tests,
  differential tests, theorems) and the gates; and the verdict layer that
  this site draws. A scheme's map links into it: focusing a block's evidence
  "Tested: all 100 KATs" opens the harness node of the Assay map.
- **The library**: its parts (reductions, signatures, harness, VOLE, binary
  fields, problems, security levels), drawn as the layers
  `scripts/check_layering.sh` enforces. These are derived from the module
  graph at the pin. Each part's headline theorems come from the API table.
- **The contract**: the eleven items a scheme repository provides (Assay
  `docs/DEVELOPMENT.md` §4.5). Each scheme map shows its own progress through
  them, read from the scheme repository's `docs/PLAN.md`.
- **Live pieces**: the four interactive figures that W4 planned (the NIST
  harness's DRBG in the browser, the anatomy of an `.rsp` record, the
  security-level check, the gates). They become focus content of the Assay
  map's nodes, not sections of a long page.

### 1.3 The author's feedback report

For every submitted scheme, the pipeline writes a report that the author
sees on the pull request (as the CI job summary and an artifact) and that the
scheme page links to:

- contract items done and open, from the repository's own `docs/PLAN.md`;
- every headline declaration with its status, and the assumptions each
  security statement names;
- blocks with no evidence at all, goals whose only evidence is *Statement
  only*, and executable functions listed as tested only, with no bridge
  theorem;
- recomputed checks that fail (§3.3), for example a parameter set whose
  challenge space is below its category;
- drift: a declaration the map names that no longer exists at the new
  commit, a status that weakened, or a statement that changed under the pin
  (the pin report of W2, per scheme).

The report never says a scheme is secure. It says what is proved, under
which assumptions, what is tested and what is missing.

## 2. What can be automated, and what cannot

This is the plan's central constraint. A verdict is automated only where a
machine-checkable source exists. Everything else is either written by a
person and reviewed, or shown as missing.

| Element | Source | Automated? | How |
| --- | --- | --- | --- |
| Blocks (which ones, and their names) | the scheme's structure | **Drafted, then confirmed by a person.** Code does not say where one mathematical idea ends and the next begins. | Drafted from the Lean module tree and namespaces; the author confirms or regroups them in the map overlay (§4). |
| Edges between blocks | Lean source at the pin | **Yes**, approximately now, exactly with an exporter | Now: module imports, plus names that occur in a declaration's statement, resolved against the declarations the map knows. With an exporter (decision D1): Lean's own constant dependency graph. |
| Which Assay construction a block instantiates | imports of Assay modules, plus names | **Yes** | A scheme module that uses, for example, `Assay.mkCanonSignatureSparse` instantiates the LESS shape; the edge, and the generic theorems on it, follow. |
| Theorems, statuses, assumptions | the repository's `docs/API_SURFACE.md` and Lean source | **Yes** | The W2 parser and cross-check, extended to scheme repositories. Statement text from `lean.mjs`. A hypothesis named in the statement is listed as the assumption. |
| Frozen headline statements | `scripts/HeadlineStatements.lean` | **Yes** | Parsed; a headline that changed between two pins is flagged in the report. |
| Contract progress (items 1 to 11) | the repository's `docs/PLAN.md` | **Yes**, as the author states it | Parsed from the template's table, shown as the author's own statement. CI results confirm the items CI checks (below). |
| Known-answer and differential test results | the scheme repository's CI at the pinned commit | **Partly** | The public GitHub API gives the conclusion of the gates' check runs for a commit. The counts need the gates to publish them as data (decision D1). A green run at the pin is shown with its link, never as a theorem. |
| Gates (no sorry, axiom audit, hypothesis consumption...) | the same CI | **Partly**, as above | Pass or fail per gate at the pin, with a link to the run. |
| Numeric goals (sizes, challenge space, security-level terms) | parameter data | **Yes, recomputed** | Parameter sets read from the repository's data (or the specification's tables in the map), recomputed here, and compared with the targets. This is the one place the site can say **Fails** by itself (§3.3). |
| Purpose and how, in words | the specification | **No** | Written by the author or by this site's maintainers, traced to `specRef`, reviewed. Scaffolded from the module and declaration docstrings, which are shown as quotes, labelled as the model's own docstrings. |
| The goal of a block | the specification's intent | **No, a person states it** | Each goal is a sentence plus the declarations that would establish it. The pipeline checks that those declarations exist and what they prove; it cannot check that the sentence matches them. Review does. |
| "This block does not achieve its goal" | — | **Only with a cited source** | A recomputed check that fails, a gate that fails at the pin, or a published refutation (a proved negation in the repository, or a disclosed finding linked as such). **The absence of a proof is never shown as a failure**: it is *No evidence* or *Statement only*. |
| Hardness of the problems | — | **No** | Assay assumes no problem is hard. A security goal's verdict always names the problem and the assumption. A worst-case reduction is shown as what it is, never as evidence of average-case hardness. |

What this means for the three schemes on the site today: no public
repository models them, so the site cites no scheme-specific Lean evidence
for them. Their maps are drawn from their published specifications. The
evidence layer can show only Assay's public, generic results (the
group-action signature bounds for LESS's shape, the VOLE layer for SDitH and
FAEST, binary fields, problems) and the site's own recomputed checks. A block
with nothing public behind it shows *No evidence*, the same verdict as any
other block without evidence; the site says nothing about work that is not
published. The automated pipeline shows its full value on a public scheme
repository, and on Assay itself, which is public and is the first full
example (R3).

## 3. The verdict model

### 3.1 Evidence kinds

| Evidence | Comes from | Shown as |
| --- | --- | --- |
| Theorem | a declaration in an API table, at a pin | its table status, word for word as the table gives it (*Proved*, *Proved (a bound on the multi-target problem)*, *Proved under assumption*, *Statement only*, *Definition*, *Interface*, *Data*), its named assumptions, a link to its line |
| Recomputed check | parameter data and a formula in this repository | *Checked: meets* or *Checked: fails*, with the numbers |
| Test | a test the gates run (known answers, differential, a self-test) | *Tested*, with the run at the pin and, once published, the counts |
| Gate | the gates' run at the pin | *Passes* or *Fails* per gate |
| Refutation | a proved negation in a public repository, or a disclosed finding | *Refuted*, with the source |
| Nothing | — | *No evidence* |

### 3.2 From evidence to a goal's verdict

A goal's verdict is the strongest thing its evidence supports, and the
verdict line says what remains open. Rules (pure functions in
`scripts/lib/verdict.mjs`, unit-tested on every combination):

1. A refutation, a failing recomputed check or a failing test the goal cites
   makes the verdict **Fails**, whatever else holds. The source is shown.
2. Otherwise, a theorem whose status is *Proved*, and whose statement the
   goal cites as establishing it, makes the verdict **Proved**. If the table
   qualifies the status (a bound, a model, a vacuity condition, as in
   *Proved; vacuous when the RSD success is below the collision term*), the
   qualifier is part of the verdict, never dropped.
3. Otherwise, *Proved under assumption* gives **Proved under assumption:**
   followed by the named assumption.
4. Otherwise, a passing recomputed check gives **Checked: meets**, with the
   numbers and the formula. It is a computation over the published
   parameters, not a theorem, and is never shown as *Proved*.
5. Otherwise, a passing test gives **Tested**. It is never shown as proved,
   and it shows the inputs it covered.
6. Otherwise, *Statement only* gives **Stated, not proved**.
7. Otherwise, **No evidence**.
8. A failing gate at the pin adds a warning to every verdict that rests on
   that repository's theorems. A theorem whose build failed, or that depends
   on `sorryAx`, is not evidence.

A block shows all of its goals. A map node summarises them as counts by
verdict ("2 proved, 1 tested, 1 no evidence"). It never shows a single
green mark for the block.

### 3.3 Recomputed checks

Numbers a page states are recomputed from data, never typed. This is the one
place the site can find, by itself, that something does not achieve its
goal. Checks are small pure functions in `js/lib/` (so the reader can rerun
them in the focus panel) and are run at build time:

- challenge-space size `C(t, w) · n^w` against `2^λ` per category (already
  done for LESS);
- public-key, secret-key and signature sizes from the specification's
  encoding formulas against its table and against the model's `ParamSet`
  data;
- a security bound's terms `count / space` against `2^−λ`, mirroring
  `Assay.SecurityLevel.Bound.Meets` (W4's planned figure);
- field moduli degree and form against the specification.

## 4. Data model

Two layers, kept apart so that a person can never overwrite what the machine
derived:

- **Derived** (`content/derived/<id>.json`, written by the ingest, committed
  like the seLe4n site's data snapshots, never edited by hand): the
  repository and commit; modules and their imports; declarations (name,
  kind, module, line, docstring, statement text, the names it mentions);
  the API table's rows with statuses; the headline freeze; the contract
  table; the Assay pin and which Assay constructions are instantiated; CI
  conclusions at the commit; a digest of the sources it read. The build
  refuses a stale snapshot (`--check`, as now for pages).
- **Map overlay** (`content/maps/<id>.json`, format `assay-web/map@1`,
  written by the author or the maintainers, reviewed): blocks, each with
  `kind`, `title`, `plain`, `precise`, `specRef`, an optional `concept` and
  `interactive`, the declarations that implement it (`implementedBy`) and
  its `goals`. Each goal has a sentence and the declarations that establish
  it (`establishedBy`) or the check that decides it (`check`). There are
  also edges that the derived data cannot see (for example a security
  property that *reduces to* a problem when the reduction is a theorem the
  map names), and layout hints (a lane, an order within the lane), never
  coordinates.

The build joins the two, and **fails when the overlay contradicts the derived
data**. That covers: a declaration that does not exist; a status claimed in
words that is stronger than the table's; a goal resting on a theorem
whose statement does not mention the block's declarations; an edge between
blocks with no derived support that is not marked as the author's reading.
The scheme manifests of today (`assay-web/scheme@1.1`) become map overlays
by a migration script: blocks keep their text, and `claims` become goals
and evidence.

## 5. The ingest pipeline

`node scripts/ingest.mjs <repository> <commit>`: Node standard library,
anonymous clone, no build of Lean.

1. Clone at the pinned commit (refused if the repository is not public, as
   grounding does now).
2. Read `lakefile.lean` for the Assay pin and the library roots.
   `lake-manifest.json` must agree, as the drift gate checks.
3. Read every module under the roots: imports, the module docstring, and
   each declaration's header, docstring and statement text (`lean.mjs`, with
   comment stripping and namespace tracking as now). Record the names each
   statement mentions, resolved against the repository's and Assay's
   declarations.
4. Parse `docs/API_SURFACE.md` (the W2 parser), `docs/PLAN.md` (the contract
   table) and `scripts/HeadlineStatements.lean`.
5. Ask the public GitHub API for the check runs at the commit: names and
   conclusions only, unauthenticated or with the workflow's read-only token.
6. Write the derived snapshot and the feedback report. On the next pin bump,
   diff against the previous snapshot.

Assay itself is ingested the same way: its roots are `Assay`, its layers come
from `scripts/check_layering.sh`, and its gates from `gates/` and
`.github/workflows/assay-gates.yml`.

**Decision D1, exactness.** Reading Lean as text is approximate. It cannot
see through notation or `open` scopes, or into proofs (which constants a
proof uses), or which axioms a constant depends on. An exporter in Assay
would be exact: a Lean metaprogram, like `gates/axiom_audit.sh`, run by the
gates after the build, that writes the declarations, their dependencies,
axioms, docstrings and the test counts as JSON. Every scheme repository would
then publish it as part of the gates. That is a change to Assay (and to the
template), so it is Adam's call: see §10.

## 6. Rendering and interaction

- **Layout at build time.** A layered layout (lanes as layers, then order
  within a lane chosen to reduce crossings, then coordinates), deterministic
  so the committed pages do not drift. Text is measured with the W1 metrics
  and labels must fit in their boxes, which the probe checks as it does for
  the figure types. Nodes and edges are the W1 figure primitives, so the
  map works without JavaScript and in print.
- **Focus at run time.** `js/map.js` (the logic in `js/lib/map.js`, no DOM,
  tested):
  - three layouts are drawn at build time (from 70rem, from 48rem, and one
    that fits a 320-pixel phone), and the stylesheet shows one. Each is 1:1,
    so selection lights the neighbourhood rather than zooming;
  - the neighbourhood is lit by class, not by inline style;
  - the panel is a region labelled by the block, right below the map, at
    every width.
  - the URL hash carries the selection, so a block can be linked;
  - the keyboard can do everything: Tab to the map, arrow keys along edges,
    Enter to focus, Escape back to the whole map. Each node has an accessible
    name that includes its verdict summary.
- **Starting state first.** The page is laid out so that its starting
  state (§1.0) is what paints first; deeper levels are closed `<details>` or
  panel sections. The probe loads each page at 320, 390 and 1280 pixels and
  checks the budgets of §1.0: no paragraph inside the starting map view, at
  most two lines of prose in a panel's first view on a desktop, every node named with a
  verdict in words, and that each deeper level opens from a visible control
  and its URL restores it.
- **One map component for both maps.** The scheme maps and the Assay map
  share the layout, the focus code and the panel; only their data differ.
- **Budgets.** The map's JS stays under a fixed size (W8's weight budget).
  The probe holds first-paint layout shift under 0.02, nothing past the
  viewport, every label inside its box at 320, 390 and 1280 pixels, both
  themes, forced colours.

## 7. Submissions (replaces W6)

An author submits a pull request that adds two files: a thin pointer,
`content/submissions/<id>.json` (repository, commit, contact; the
specification is the map's), and the map overlay, `content/maps/<id>.json`,
with the snapshot the ingest writes from the pointer,
`content/derived/<id>.json` (done in R6: `docs/SUBMISSIONS.md`). The pointer
lives apart from `content/schemes/`, which still holds the manifests R7
migrates. CI runs the ingest on the
pointer. It writes the derived snapshot into the build, builds a preview and
publishes the feedback report as the job summary and an artifact. Then a
maintainer reviews the overlay against the specification and the derived
data. The trust model of the first plan stands:

- `pull_request` only, never `pull_request_target`, with no secrets;
- public repositories at fixed commits only;
- CODEOWNERS review;
- only a maintainer sets `reviewed`;
- data-only formats, size limits, bidi refusal everywhere, and a fuzz test
  of the markup and the renderers.

A generator, `node scripts/draft-map.mjs <repository> <commit>`, writes a
first overlay from the derived data: one block per module or namespace, each
block's declarations, and goals proposed from the API table's headline
theorems. The author regroups the blocks, writes the words and confirms the
goals. The machine proposes and a person decides.

## 8. What is reused

| Merged work | Becomes |
| --- | --- |
| Build, CSP, markup, assets, deploy (W0) | unchanged |
| Figure toolkit (W1) | the map's primitives; diagrams inside focus panels |
| Grounding, API-table cross-check, pin report, review records (W2) | the core of the ingest and of the verdict engine; review records attach to overlay blocks |
| Concept pages and their interactive figures (W3, first part) | focus content: a block that builds on a concept embeds its figure and links its page |
| LESS, SDitH, FAEST manifests | migrated to map overlays (§4); their text is kept |
| `how-it-works` page | the Assay map's focus content |

## 9. Workstreams (replace W3 to W9)

| # | Delivers | Depends on |
| --- | --- | --- |
| R0 | This plan | — |
| R1 | **Verdict engine and map format**: `verdict.mjs` with the rules of §3.2 tested on every combination; `assay-web/map@1` and its checks; the join of derived and overlay data and the contradictions it refuses | R0 |
| R2 | **Map renderer and focus**: build-time layout, static SVG and text outline, `js/map.js` focus, panel and keyboard, the starting states and drill-down of §1.0 (home, scheme, block, layer) with the probe's budget checks | R1 |
| R3 | **Assay ingested, and the Assay map**: ingest of Assay at the pin (modules, layers, API table, gates, contract); the Assay map with the W4 live pieces as focus content; replaces `how-it-works`. In two parts: first the ingest and the map (done); then the live pieces (the NIST harness in the browser with a whole `.rsp` record of Assay's toy scheme, field by field, and the security-level check; done) | R1, R2 |
| R4 | **LESS as a map**: overlay migrated and completed against the version 2.0 specification, recomputed size checks, concepts embedded, Assay's generic results as the only Lean evidence | R2 |
| R5 | **Ingest of scheme repositories and the feedback report**, tested on a scheme repository made from Assay's template (public test fixture made by `new_scheme_repo.sh`, holding no scheme). First part done: `scripts/ingest-scheme.mjs` and the report; joining a scheme's snapshot to its map comes with R6/R7, when a public scheme repository exists | R1, R3 |
| R6 | **Submissions**: pointer format, `draft-map.mjs`, CI preview and report, trust model, fuzz tests, size limits. Done, with the join of a scheme snapshot to its map (ownership and edges; a scheme map's goals cite claims and checks, not the repository's own theorems, which comes with R7) | R5 |
| R7 | **SDitH and FAEST as maps**, including the remaining concepts (VOLE from seeds, QuickSilver, syndrome decoding) as their blocks' focus content. First part done: the three concept pages, from Assay's Lean at the pin and the published papers; the Assay map's VOLE part links its page. Second part: the FAEST map (`content/maps/faest.json`, version 3.0 specification), with recomputed public-key and signature sizes for its twelve parameter sets. Third part: the SDitH map (`content/maps/sdith.json`, version 3.0 specification), with recomputed key and signature sizes, the soundness rule and the consistency-check margin for its twelve parameter sets | R2, R4 |
| R8 | **Accessibility and quality**: screen readers on the map and panel, keyboard, forced colours, weight and layout-shift budgets, print. First part done: the probe holds first-paint layout shift under 0.02 (the map pages no longer shift), visits every page in forced colours and checks print; `weight.test.mjs` budgets the scripts. Second part: the map is one Tab stop (a roving tabindex), each box is described by its connections and the map by its keyboard hint | R2 to R7 |
| R9 | **Release**: author review, launch checklist, the weekly pin report per scheme | all |
| (D1) | **Exporter in Assay** (if Adam agrees): exact dependencies, axioms, test counts as JSON from the gates | — |

Milestones: **M1** R1 and R2, a map that works on LESS's current content.
**M2** R3, Assay explained as a map, derived from its source. **M3** R4 to R6,
a complete scheme map and an open submission path with automated feedback.
**M4** R7 and R8. **M5** R9.

## 10. Decisions needed

- **D1. Where the precise data comes from.** (a) Start with text parsing in
  this repository, which needs no change to Assay, and add an exporter to
  Assay's gates later for exact dependencies, axioms and test counts
  (recommended). (b) Build the exporter in Assay first. (c) Text parsing only,
  no Assay changes.
- **D2. Where map overlays live**: here, reviewed by pull request
  (recommended, as for manifests), or in each scheme repository.
- Still open from the first plan: who besides Adam may review; whether to
  add schemes Assay does not yet cover (as maps without evidence); whether
  LESS stays in the main list after round 3.

## 11. Risks

| Risk | Mitigation |
| --- | --- |
| An automated verdict says more than the evidence | the rules of §3.2, tested exhaustively; qualifiers kept verbatim; *No evidence* is never *Fails*; review of every goal sentence |
| A goal sentence misstates its theorem | the build refuses a goal whose theorem does not mention the block's declarations; review reads the statement beside the goal |
| Text parsing of Lean misses a dependency | edges from text are labelled as derived from names; D1's exporter makes them exact |
| Private work leaks | public-only clones; naming test; nothing from private repositories in derived data |
| The map is unreadable on a phone | 1:1 with scrolling, a bottom-sheet panel, the text outline, the probe at 320 pixels |
| A submitted overlay attacks readers | data-only format, escaping renderers, size limits, fuzz tests, no secrets in CI |
