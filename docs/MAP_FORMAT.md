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
manifest (`content/maps/less.json` is the example). The page starts small:
the scheme's name, one line, and the map, whose boxes are links to the
blocks. Selecting a box shows that block alone, with its purpose and its
goals' verdicts; its layers (how it works, goals and evidence, connections)
open from there. Without JavaScript every block is listed below the map,
each with its layers closed.

## Top level

| Field | Required | Meaning |
| --- | --- | --- |
| `schema` | yes | `"assay-web/map@1"` |
| `id` | yes | `[a-z][a-z0-9-]*`, equal to the file name |
| `title` | yes | The scheme's name, or "How Assay works" |
| `subject` | yes | `"scheme"` or `"assay"` |
| `summary` | yes | The one line above the map, at most 160 characters (markup) |
| `scope` | no | One line, shown with the map, on what the cited evidence is about (at most 160 characters) |
| `family`, `standardisation`, `contentStatus`, `order` | for a scheme (`order` optional) | As in a manifest: what the schemes list and home page show |
| `overview` | no | `{ text, figure?, figureCaption? }`, shown closed under the map |
| `errata` | no | As in a manifest |
| `specification` | for a scheme | `{ title, version, date, url }`, as in a manifest |
| `sources` | no | Repositories beyond Assay, as in a manifest |
| `provenance` | yes | `{ author, reviewed? }`, as in a manifest |
| `parameters` | no | The parameter table, as in a manifest; recomputed checks read it |
| `lanes` | yes | `[{ id, title }]`, in drawing order; a title is at most 28 characters |
| `blocks` | yes | The building blocks (below) |
| `edges` | no | How blocks relate (below) |
| `limits` | no | What the map does not claim (text blocks) |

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
  `property`.
- `lane`: one of the map's lanes. `order` (an integer) places the block within
  its lane, as a hint to the layout.
- `title`: the node's label, at most 32 characters, with no word wider than
  a box on a phone (about 14 characters); the build refuses one that is.
- `purpose`: what the block is for, in plain words, at most 140 characters.
  This is the first thing a focused block shows (plan §1.0).
- The *How* layer uses the same fields as a manifest's block: `status`
  (`written` or `outline`), `plain`, `precise`, `specRef`, `figure`,
  `interactive`, `concept` and `reviewed`. A written block has `plain`,
  `precise` and `specRef`.
- `context`: library claims about what the block *is*, such as definitions,
  interfaces and data. They are shown but establish nothing.
- `goals`: what the block is meant to achieve.
  - `text` states the property, in at most 200 characters.
  - `establishedBy` lists the library claims that would establish it.
  - `check` names a recomputed check.
  - `refutedBy` lists publications that refute it: `[{ text, date, url }]`.

  A goal with none of these is allowed. Its verdict is *No evidence*.

**No status words.** A `purpose` or a goal's `text` may not say *proved*,
*proven*, *verified*, *machine-checked*, *tested* or *formally checked*. The
status belongs to the verdict, which comes from the evidence.

## Edges

```json
{ "from": "forgery", "to": "mce", "type": "reduces-to", "basis": "less-shape-bound" }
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

To add a check, give it an entry in `CHECKS` (`scripts/lib/checks.mjs`) and
tests that confirm it against an independent count (`scripts/test/checks.test.mjs`).

## What the join refuses

The join refuses a map when any of these holds:

- a goal, a context entry or an edge cites a claim that does not exist, or that
  `ground.mjs --write` has not grounded;
- a goal is established by a definition, an interface or data;
- a goal or a purpose contains a status word;
- a goal names an unknown check, or one whose columns the parameter table lacks;
- an edge ends on a block of the wrong kind for its type;
- an `instantiates`, `reduces-to` or `assumes` edge has neither a basis nor a
  reading;
- an edge is duplicated or ends nowhere;
- a text goes past its budget.

`scripts/test/map.test.mjs` has one test for each of these.
