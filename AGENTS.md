# Guidance for contributors and coding agents

> `CLAUDE.md` and `AGENTS.md` are byte-identical. Change both in one commit.

This repository is a static site that explains post-quantum signature schemes
block by block and cites what Assay (`swva-technologies/assay`) proves or
checks about each block. Read `README.md`, then `docs/DEVELOPMENT.md`; the
manifest format is `docs/SCHEME_MANIFEST.md`, the map format
`docs/MAP_FORMAT.md`, submissions `docs/SUBMISSIONS.md`,
translations `docs/TRANSLATIONS.md`; the plan is
`docs/planning/PLAN_2026-12_ASSAY_WEB.md`.

## Before every commit

```bash
node scripts/build.mjs        # content/ → HTML; commit source and output together
./scripts/check.sh            # unit tests, build drift, syntax
node scripts/ground.mjs       # when content/assay.json or a manifest's claims changed
node scripts/ingest.mjs       # when the Assay pin moves: content/derived/assay.json
node scripts/submissions.mjs --write   # when a submission's pointer changes
```

Run the browser probe (`scripts/smoke.mjs`, see `docs/DEVELOPMENT.md` §6) when
touching CSS, `js/`, figures or page structure.

## Rules

- **Published sources only.** Never name, link or describe a scheme model
  kept in a private repository, or any unpublished finding. Cite declarations
  in public repositories at pinned commits only.
- **Status as Assay gives it.** A claim's status is the one in Assay's
  `docs/API_SURFACE.md` at the pinned commit, never stronger. A security bound
  names the problem it bounds by and the assumption under which it reads as
  security. Worst-case reductions are never evidence of average-case hardness.
- **Verdicts come from evidence.** A map never states a status in words; the
  verdict engine (`scripts/lib/verdict.mjs`) gives it. A missing proof is
  *No evidence*, never a failure.
- **English is the source.** Every word the site shows goes through `t()`
  (`scripts/lib/i18n.mjs`); translations live in `content/i18n/` and follow
  `docs/TRANSLATIONS.md`: they say what the English says, with one fixed word
  per status, and are labelled as machine translations until a reader who
  knows the subject has checked them.
- **Correct before complete.** Every precise layer traces to a section of the
  specification version the page names (`specRef`). Mark a block *outline*
  rather than guess.
- **No dependencies.** No framework, bundler, CDN, web font, analytics or npm
  runtime package. Build tooling uses Node's standard library.
- **No HTML from content, no HTML sinks.** Content text goes through
  `scripts/lib/markup.mjs`; diagrams through `scripts/lib/figure.mjs`. In `js/`,
  build DOM with `js/lib/svg.js`; never `innerHTML`, `eval`, `fetch`, inline
  script, inline style or event-handler attributes. The CSP forbids them.
- **Generated pages are not edited by hand.** `index.html`, `start.html`, `how-it-works.html`,
  `schemes/*.html`, `concepts/*.html` and the language folders come from `content/`; `site.test.mjs`
  fails on drift. `content/derived/` comes from `scripts/ingest.mjs` (Assay)
  and `scripts/submissions.mjs` (submitted repositories) and is not edited by
  hand either; maps take their edges from it.
- **Mobile first, accessible.** Pages work without JavaScript; figures have
  text alternatives; text tokens keep 4.5:1 contrast in both themes.
- **Pictures first.** A scheme page leads with its story, its anatomy and a
  figure for every block (plan §0.1). A figure shows only what the block's
  text and the cited specification section say; an analogy is marked as one.
  The header holds the logo, the navigation and the theme switch, nothing
  else.
