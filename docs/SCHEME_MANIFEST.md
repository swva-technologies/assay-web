# Scheme manifests

A scheme page on this site is one JSON file, `content/schemes/<id>.json`,
in the format `assay-web/scheme@1.1`. The build checks it
(`scripts/lib/schema.mjs`) and renders it (`scripts/lib/render.mjs`); this
document and the checker must agree. A scheme with a map
(`content/maps/<id>.json`, [`MAP_FORMAT.md`](MAP_FORMAT.md)) has no manifest:
the map is its page. Every published scheme now has a map, so
`content/schemes/` is empty; `scripts/test/fixtures/example-manifest.json` is
an outline example.

A manifest is **data only**. It cannot carry HTML, SVG, CSS or script: text
goes through a small markup, diagrams are boxes and arrows the site draws,
and interactive figures are chosen from the site's own list. That is what
makes it safe to publish manifests written outside this repository.

## Top level

| Field | Required | Meaning |
| --- | --- | --- |
| `schema` | yes | `"assay-web/scheme@1.1"` (`"assay-web/scheme@1"` is still read, without `concept`) |
| `id` | yes | `[a-z][a-z0-9-]*`, equal to the file name; the page is `schemes/<id>.html` |
| `order` | no | Position in lists (smaller first) |
| `name` | yes | The scheme's name, as its authors write it |
| `family` | yes | One line: the kind of scheme (markup) |
| `summary` | yes | Two sentences a non-specialist can follow (markup) |
| `search` | no | `{ title, description }` for search results, as in a map ([`MAP_FORMAT.md`](MAP_FORMAT.md)) |
| `standardisation` | yes | Where the scheme stands, and which version the page follows (markup) |
| `contentStatus` | yes | `outline`, `partial` or `complete` |
| `specification` | yes | `{ title, version, date: "YYYY-MM-DD", url }`, an `https` link to the document the page follows |
| `provenance` | yes | `{ author, reviewed?: <review> }`; a review of the whole page, set only by a maintainer (see below) |
| `sources` | no | Repositories that claims cite, beyond Assay: `{ "<key>": { repository: "owner/name", commit: "<40 hex>" } }` |
| `overview` | yes | `{ text: [blocks], figure?: <figure>, figureCaption? }` |
| `parameters` | no | `{ caption, columns: [{ key, label }], rows: [{ <key>: string or number }] }` |
| `blocks` | yes | The building blocks, in reading order (below) |
| `limits` | no | What the page does not claim (text blocks) |
| `errata` | no | Corrections after publication: `[{ date, block?, text }]`, shown in a *Corrections* section |

## Building blocks

```json
{
  "id": "seed-tree",
  "title": "The seed tree: revealing many seeds cheaply",
  "status": "written",
  "plain": ["What it is for, in words a non-specialist can follow."],
  "precise": ["The exact statement, with notation: $C(t, w)$ …"],
  "specRef": "§3.1, Algorithms 12–14",
  "figure": { "type": "flow", "…": "…" },
  "figureCaption": "…",
  "interactive": "seed-tree",
  "claims": ["seed-tree", { "source": "…", "status": "proved", "module": "…", "declarations": ["…"], "statement": "…" }],
  "reviewed": { "by": "…", "date": "2026-12-16", "commit": "<40 hex>" }
}
```

- `status`: `written` (needs `precise` and `specRef`) or `outline`.
- `plain` is required; `precise` is shown behind *Precisely* and opened by the
  page-wide switch.
- `claims`: a string cites a result from `content/assay.json`; an object cites
  a declaration in one of the manifest's `sources`. `status` is one of
  `proved`, `assumption`, `tested`, `interface`, `definition`, `statement`, `data`,
  and must be the status the source repository itself gives. A claim with
  status `assumption` names that assumption in `assumption`. A statement of a
  security bound names the problem it bounds by and the assumption under which
  it reads as security. For a claim cited from Assay, `ground.mjs` checks the
  status against Assay's API table at the pinned commit and records the
  table's own words (`surface`, shown beside the chip). A cited name the table
  calls a definition is listed in the claim's `definitions`; a cited name that
  is not a headline result (not in the table) is listed in `supporting`. Both
  are labelled on the page.
- `reviewed` (written blocks only): who reviewed the block, when, and the
  commit of this repository whose text they read. CI fails when the block,
  or a library claim it cites, has changed since that commit; the page shows
  the review, or *Not yet reviewed*.
- `interactive`: one of the site's figures: `seed-tree`, `identification-round`,
  `fiat-shamir` or `binary-field` (the list is `INTERACTIVE` in
  `scripts/lib/schema.mjs`).
- `concept` (format 1.1): the id of a concept page under `content/concepts/`
  that the block builds on, such as `seed-trees`. The block links to it, and
  the concept page lists the block. Explain what is particular to the scheme
  in the block and leave the shared idea to the concept page.

## Text markup

Text fields are a string (one paragraph) or an array of blocks: a string is a
paragraph, `{ "list": [...] }` a bulleted list, `{ "steps": [...] }` a numbered
list, `{ "note": "..." }` a callout. Inside a string:

| Write | Get |
| --- | --- |
| `` `code` `` | code |
| `*emphasis*`, `**strong**` | emphasis, strong |
| `$C(t, w) · n^w$` | notation, shown as written (use Unicode: `≤`, `Δ`, `−`), except that `^` and `_` raise and lower the next `{group}`, run of digits or character: `2^{128}`, `F_{2^κ}`, `Q_i`. A backslash keeps the next character: `opt\_rand` |
| `[text](https://…)` | an external link |
| `[text](../index.html#anchor)`, `[text](#anchor)` | a link within the site (checked) |
| `\*` | a literal `*` (any character) |

Everything else is text. `<`, `>` and `&` are escaped; no other scheme than
`https:` makes a link.

## Diagrams

A figure (`overview.figure`, or `figure` in a block) is data that the site
draws. Every figure has a `type`, a `title` and a `description`; the title
and description are its text alternative, so the description says in
sentences what the figure shows. The figure gallery (`figures.html` on the
site) draws an example of each type with its JSON.

| Type | Draws | Laid out |
| --- | --- | --- |
| `sequence` | 2–4 `parties` and `steps`: a message `from` one party `to` another, or a step `at` one party | from the text |
| `matrix` | `rows` of entries (≤ 8 characters), optional `rowLabels` and `colLabels`, `regions` (inclusive `rows`/`cols` ranges, from 0) and `brackets` naming column or row ranges | from the entries |
| `bits` | `fields` of a `bit` or `byte` string, each `length` × `scale` pixels wide; optional `value` and `size` | to scale |
| `tree` | a binary tree of `depth` 1–6 in heap order (root 1, children 2i and 2i + 1), optionally truncated to its first `leaves`; `roles`, `labels` by node | from the depth |
| `stack` | `layers`, top first, of boxes, and `imports` from a box to a box in a lower layer | from the layers |
| `scene` | who holds what, top to bottom: `rows` of `items` (an `icon` from the site's set, or a `glyph` of up to three characters, with a `label` and optional `sub`), one `step`, or a `send` between two of 2–3 optional `columns`; arrows join rows down the columns both touch | from the rows, 280 pixels wide unless `width` says otherwise |
| `tape` | 1–4 `strings` of bytes or bits as ribbons that wrap at `perRow` units, every string to the same scale; `parts` with a `length`, numbered (on a leader when a part is too narrow), and a key with each part's size (`"key": false` leaves the key to the page) | to scale |
| `flow` | `nodes` and `edges` at your coordinates, optional `lanes` | by hand |

```json
{
  "type": "sequence",
  "title": "An identification round",
  "description": "The prover sends a commitment; the verifier answers with a challenge; …",
  "parties": [{ "id": "prover", "label": "Prover", "role": "secret" },
              { "id": "verifier", "label": "Verifier", "role": "public" }],
  "steps": [{ "from": "prover", "to": "verifier", "label": "commitment" },
            { "at": "verifier", "label": "draw a challenge", "role": "hash" }]
}
```

A `scene` is the type for a mechanism or a step of a story: what goes in, what
is done, what comes out, and who holds each thing. It is narrow on purpose, so
it is drawn at its own size on a phone:

```json
{
  "type": "scene",
  "title": "Encrypting one block",
  "description": "A key and an input block go into the cipher, and an output block comes out.",
  "rows": [
    { "items": [{ "icon": "key", "label": "key", "sub": "k", "role": "secret" },
                { "glyph": "x", "label": "input", "role": "public" }] },
    { "step": { "icon": "cipher", "label": "encrypt" } },
    { "items": [{ "glyph": "y", "label": "output", "role": "public" }] }
  ]
}
```

The icons are listed, drawn, in the figure gallery (`ICONS` in
`scripts/lib/figures/icons.mjs`): people (`person`, `people`), things kept or
shown (`key`, `lock`, `envelope`, `envelope-open`, `document`, `stamp`, `pen`,
`eye`, `eye-off`), randomness and data (`dice`, `hash`, `seed`, `tree`, `bits`,
`stack`, `grid`), operations (`cipher`, `xor`, `sum`, `equal`, `repeat`, `line`,
`curve`, `code`, `flask`, `computer`, `atom`) and outcomes (`check`, `cross`,
`question`, `shield`, `mountain`). An icon is a picture of a kind of thing, not
a claim: the label says what the thing is.

Practical limits of a scene, which the build enforces by measuring: with two
columns a column is about 130 pixels wide, so a step `at` one column fits two
short words a line (leave out its icon to gain room), and a `send` label fits
about 28 characters. Rows are joined by arrows down the columns they share;
`"flow": false` on a row leaves the arrow into it out, for rows that are not
a sequence. To show several parties, prefer one scene per exchange to one
tall scene.

Use `flow` only when no other type fits:

```json
{
  "type": "flow",
  "title": "One identification round",
  "description": "The text alternative: what the figure shows, in sentences.",
  "width": 760, "height": 330,
  "lanes": [{ "x": 5, "y": 5, "w": 330, "h": 320, "label": "Prover" }],
  "nodes": [{ "id": "commit", "x": 25, "y": 125, "w": 290, "h": 60,
              "title": "Commit", "lines": ["random h; send canon(h·x₀)"], "role": "hash" }],
  "edges": [{ "from": "commit", "to": "challenge", "label": "commitment", "dashed": false }]
}
```

Roles: `secret`, `public`, `hash` (hashing and randomness), `proof` (checks),
`neutral`. The legend under a figure names the roles it uses (a story's
steps share one legend above the acts). An icon's drawing and an arrowhead
are written once a page, in a sheet at the top of the page's content, and
every figure refers to them. Figures are
drawn at 1:1 and scroll sideways on a narrow screen rather than shrink, up to
1600 × 2000 pixels. The checker refuses text it estimates too wide for its
box or field, a box outside a flow's view box, ranges outside a matrix and
imports that go upwards; the browser probe then measures the drawn text:
inside its box, inside the drawing, and never on top of other text.

## Submitting a scheme

The workflow below is the intended one; the plan
(`docs/planning/PLAN_2026-12_ASSAY_WEB.md`, workstream W6) builds the parts
not yet in place.

1. **Write the manifest** from the published specification. Cite only
   declarations in public repositories at fixed commits.
2. **Check it locally**: `node scripts/build.mjs`, `./scripts/check.sh` and
   `node scripts/ground.mjs`.
3. **Open a pull request** adding `content/schemes/<id>.json` (and nothing
   else). CI runs the checks, grounding and the browser probe.
4. **Review.** A maintainer reads each written block against the
   specification and the cited sources, using the checklist in the pull
   request template, then records `reviewed` on the block (or
   `provenance.reviewed` for the whole page) with the commit they read.
   `scripts/check-reviews.mjs` holds the record to that text: change the
   block, and it is no longer reviewed until someone reads it again.
5. **Corrections.** An error found after publication is fixed and listed in
   `errata`, so a reader who saw the old text can tell what changed.

What is trusted, and what is not:

- The manifest is untrusted input: it is only ever escaped and drawn by the
  site's own code. A manifest cannot add script, styles, fonts, requests or
  links other than `https`.
- A citation is checked mechanically (the declaration exists at the commit, in
  a public repository) but its *meaning* is checked by review: the build
  cannot tell whether a statement matches the theorem.
- Review is about accuracy and the release rules: statuses as the source
  gives them, assumptions named, worst-case results not presented as
  average-case hardness, no information about unpublished work.
