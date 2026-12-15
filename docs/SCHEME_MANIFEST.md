# Scheme manifests

A scheme page on this site is one JSON file, `content/schemes/<id>.json`,
in the format `assay-web/scheme@1`. The build checks it
(`scripts/lib/schema.mjs`) and renders it (`scripts/lib/render.mjs`); this
document and the checker must agree. `content/schemes/less.json` is a complete
example.

A manifest is **data only**. It cannot carry HTML, SVG, CSS or script: text
goes through a small markup, diagrams are boxes and arrows the site draws,
and interactive figures are chosen from the site's own list. That is what
makes it safe to publish manifests written outside this repository.

## Top level

| Field | Required | Meaning |
| --- | --- | --- |
| `schema` | yes | `"assay-web/scheme@1"` |
| `id` | yes | `[a-z][a-z0-9-]*`, equal to the file name; the page is `schemes/<id>.html` |
| `order` | no | Position in lists (smaller first) |
| `name` | yes | The scheme's name, as its authors write it |
| `family` | yes | One line: the kind of scheme (markup) |
| `summary` | yes | Two sentences a non-specialist can follow (markup) |
| `standardisation` | yes | Where the scheme stands, and which version the page follows (markup) |
| `contentStatus` | yes | `outline`, `partial` or `complete` |
| `specification` | yes | `{ title, version, date: "YYYY-MM-DD", url }`, an `https` link to the document the page follows |
| `provenance` | yes | `{ author, reviewed?: { by, date } }`; `reviewed` is set only by a maintainer (see below) |
| `sources` | no | Repositories that claims cite, beyond Assay: `{ "<key>": { repository: "owner/name", commit: "<40 hex>" } }` |
| `overview` | yes | `{ text: [blocks], figure?: <figure>, figureCaption? }` |
| `parameters` | no | `{ caption, columns: [{ key, label }], rows: [{ <key>: string or number }] }` |
| `blocks` | yes | The building blocks, in reading order (below) |
| `limits` | no | What the page does not claim (text blocks) |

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
  "claims": ["seed-tree", { "source": "…", "status": "proved", "module": "…", "declarations": ["…"], "statement": "…" }]
}
```

- `status`: `written` (needs `precise` and `specRef`) or `outline`.
- `plain` is required; `precise` is shown behind *Precisely* and opened by the
  page-wide switch.
- `claims`: a string cites a result from `content/assay.json`; an object cites
  a declaration in one of the manifest's `sources`. `status` is one of
  `proved`, `assumption`, `tested`, `interface`, `definition`, `statement`,
  and must be the status the source repository itself gives. A statement of a
  security bound names the problem it bounds by and the assumption under which
  it reads as security.
- `interactive`: one of the site's figures (`seed-tree` today).

## Text markup

Text fields are a string (one paragraph) or an array of blocks: a string is a
paragraph, `{ "list": [...] }` a bulleted list, `{ "steps": [...] }` a numbered
list, `{ "note": "..." }` a callout. Inside a string:

| Write | Get |
| --- | --- |
| `` `code` `` | code |
| `*emphasis*`, `**strong**` | emphasis, strong |
| `$C(t, w) · n^w$` | notation, shown as written (use Unicode: `≤`, `Δ`, `⁻¹`) |
| `[text](https://…)` | an external link |
| `[text](../index.html#anchor)`, `[text](#anchor)` | a link within the site (checked) |
| `\*` | a literal `*` (any character) |

Everything else is text. `<`, `>` and `&` are escaped; no other scheme than
`https:` makes a link.

## Diagrams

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
`neutral`. The checker refuses a box outside the view box and text it
estimates too wide or too tall for its box; the browser probe measures the
drawn text as well.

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
4. **Review.** A maintainer reads the page against the specification and the
   cited sources, then adds `provenance.reviewed`. A page without it shows
   "Not yet reviewed".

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
