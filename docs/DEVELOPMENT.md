# Development

How to run the site locally, how it is put together, and how to change it.

## 1. Run it locally

You need:

- **Node.js 22 or later** for the build, tests and grounding (standard library
  only; there is nothing to `npm install` for the site);
- **git**, and network access to GitHub, for `scripts/ground.mjs`;
- optionally **Playwright** for the browser probe (section 6).

```bash
git clone https://github.com/swva-technologies/assay-web
cd assay-web
./scripts/check.sh                                # everything that needs no network
node scripts/serve.mjs                            # the site, as it is published
```

Open <http://127.0.0.1:4180/>. `scripts/serve.mjs` serves only the
files a deploy publishes, under the same path as the published site, and
answers a missing page with `404.html` and status 404, as GitHub Pages does
(`PORT=8000` picks another port; restart it after a build). Serve over HTTP
rather than opening the files directly: ES modules do not load from `file://`
URLs.

The site is plain files. The built pages are committed; the deploy copies
the published ones as they are (section 8).

## 2. How it is put together

```
content/  ──scripts/build.mjs──▶  index.html, how-it-works.html, 404.html,
                                  schemes/*.html, concepts/*.html,
                                  sitemap.xml, robots.txt,
                                  and the translated pages in
                                  zh/, hi/, es/, ar/, fr/, pt/
                                  (static files, committed)
css/assay.css, js/            ──▶ loaded by every page at run time, by URLs
                                  that carry their version (?v=<hash>)
```

**Build time** (Node, `scripts/`): the build reads `content/`, checks it, and
writes static HTML. Everything that turns content into markup lives here:

| File | Role |
| --- | --- |
| `scripts/build.mjs` | The build. `--check` fails when a committed file is stale. |
| `scripts/lib/assets.mjs` | Asset versions: a hash of each file and, for a module, of everything it imports; stamped into the pages and into the modules' own import specifiers. |
| `scripts/lib/publish.mjs` | The list of published files. |
| `scripts/lib/render.mjs` | The page shell (head, header, footer), the scheme pages and the concept pages. |
| `scripts/lib/i18n.mjs` | Languages: `t()` for every word the site shows, keyed by the English text; the checks a translation must pass; links between languages. See [`TRANSLATIONS.md`](TRANSLATIONS.md). |
| `scripts/translations.mjs` | What each language still lacks, page by page, and the entries no page uses; `--missing` writes a catalogue to fill in. |
| `scripts/lib/markup.mjs` | The inline text markup: the only way content text becomes HTML. Escapes everything else. |
| `scripts/lib/figure.mjs` | Declarative diagrams: checks a figure and draws it as SVG, with its legend. An icon is a reference to a symbol and an arrowhead to a marker; the page shell (`sheet` in `render.mjs`) writes each one the page uses once, at the top of `<main>`. |
| `scripts/lib/figures/` | One module per figure type (`flow`, `sequence`, `matrix`, `bits`, `tree`, `stack`, `scene`, `tape`), the icon set a scene names (`icons.mjs`) and their shared helpers. |
| `scripts/lib/schema.mjs` | The scheme manifest and concept page formats and their checks. |
| `scripts/lib/map.mjs` | The map format (`assay-web/map@1`, [`MAP_FORMAT.md`](MAP_FORMAT.md)): its checks, and the join with the evidence that refuses contradictions. |
| `scripts/lib/verdict.mjs` | The verdict model: from a goal's evidence to what it establishes, in Assay's vocabulary. |
| `scripts/lib/checks.mjs` | Recomputed checks over a map's parameters, compared exactly. |
| `scripts/lib/map-layout.mjs` | A map's layout, at build time: lanes, rows, three widths, edges routed around boxes. |
| `scripts/lib/map-render.mjs` | A map's page: the SVG layouts, the text outline, each block with its layers. |
| `scripts/lib/map-derived.mjs` | A map joined with derived data (Assay's, or a submitted scheme repository's): who owns each module and file, edges from imports and workflow calls, layers recomputed, gate results. |
| `scripts/ingest.mjs` | Reads Assay at the pin into `content/derived/assay.json` (modules, imports, layers, the gates' results in Assay's CI, the contract); `--check` fails when it is stale. |
| `scripts/lib/ingest.mjs` | The ingest's parsers: imports, docstrings, the layering script, the gates' steps, the contract, leading comments. |
| `scripts/lib/github.mjs` | The public GitHub API, read only: a file at a commit, and how each gate step ended in the run at a commit. |
| `scripts/ingest-scheme.mjs` | Reads a scheme repository made from Assay's template, at one commit, and writes the author's feedback report (and, with `--out`, a derived snapshot). See "Read a scheme repository" below. |
| `scripts/lib/scheme-ingest.mjs` | One ingest of a scheme repository: its files read at a commit (anonymously), the snapshot, the gates' results, the report. Shared by the three scripts that read scheme repositories. |
| `scripts/submissions.mjs` | For each pointer in `content/submissions/`, the ingest of its repository: `--write` writes `content/derived/<id>.json`, `--check` fails when it is stale; each report goes to the job summary and, with `--reports DIR`, to a file. See [`SUBMISSIONS.md`](SUBMISSIONS.md). |
| `scripts/lib/submission.mjs` | The pointer format (`assay-web/submission@1`), its link to its map and snapshot, and the shape of a scheme snapshot. |
| `scripts/draft-map.mjs`, `scripts/lib/draft-map.mjs` | A first map of a scheme from its repository: pointer, snapshot and outline overlay, and notes with the goals the API table suggests. |
| `scripts/lib/content-json.mjs` | The strict reader every JSON file under `content/` goes through: size limits, no duplicate keys, no control, bidirectional or invisible character anywhere. |
| `scripts/lib/scheme-repo.mjs` | The scheme ingest's readers: the lakefile and its pins, modules and declarations, the API table, the headline freeze, `docs/PLAN.md`'s contract, parameter sets, named hypotheses; and drift between two snapshots. |
| `scripts/lib/report.mjs` | The author's feedback report, as Markdown. |
| `scripts/test/fixtures/` | A repository made by Assay's `scripts/new_scheme_repo.sh`, holding no scheme, and its expected report. |
| `scripts/lib/lean.mjs` | Finds a declaration in Lean source (comments stripped, namespaces tracked). |
| `scripts/ground.mjs` | Checks every cited declaration exists at its pinned commit, and every status against the citing repository's API table there (Assay's, or a map source's own). |
| `scripts/lib/api-surface.mjs` | Reads Assay's `docs/API_SURFACE.md` and cross-checks a claim's status against it. |
| `scripts/lib/git.mjs` | Anonymous shallow checkouts of public repositories. |
| `scripts/pin-report.mjs` | What moving the Assay pin to `main` would change, as Markdown. |
| `scripts/check-reviews.mjs` | Review records match the text that was reviewed. |
| `scripts/check.sh` | Unit tests, build drift, syntax: run before every commit. |
| `scripts/serve.mjs` | Local server that behaves like the published site. |
| `scripts/stage.mjs` | Copies the published files into a folder for the deploy. |
| `scripts/smoke.mjs` | Headless-browser probe of every page. |
| `scripts/social-image.mjs` | Draws the social preview `social.png` (run by hand). |

**Run time** (browser, `js/`): progressive enhancement only. A page is
complete without script.

| File | Role |
| --- | --- |
| `js/theme.js` | Classic script in `<head>`: applies the theme before first paint and marks the page as scripted (`.js`), which is how the stylesheet shows the controls that need script (the theme toggle in the header, the reading level, tabs) with no layout shift. |
| `images/logo-{light,dark}.png`, `favicon.{svg,png}`, `apple-touch-icon.png` | Assay's logo, from Assay's `assets/` (`Assay_logo_1024.png` and `Assay_logo_1024_dark.png` at `346dace`), cropped and scaled. The header shows the black mark on the light theme and the white one on the dark theme (the toggle, else the system's). `favicon.svg` holds both and follows the system's colour scheme; `favicon.png` (light) is for browsers without SVG icons, and the touch icon is black on white. To update them, crop the new files the same way and rebuild: the build versions each file. |
| `js/app.js` | Module: the Plain/Precise switch, a story's tabs (`[data-tabs]`), the anatomy's chooser (`select[data-anatomy-for]`), opening whatever a link lands in (an act, a card, a layer), mounting interactive figures from a fixed table. |
| `js/anatomy.js` | Draws a scheme's anatomy for the parameter set a reader picks, from the lengths the page carries; loaded when the chooser is first used. |
| `js/lib/tape.js` | The `tape` figure's layout as shapes, with no DOM: the build draws from it (`scripts/lib/figures/tape.mjs`) and so does `js/anatomy.js`, so both draw the same. |
| `js/lib/svg.js` | Builds DOM and SVG node by node; refuses `on*` and `style` attributes. |
| `js/map.js` | A map's focus: a click, a tap or Enter selects a box in place, lights it, its lines and its neighbours, and shows what the block is under the map, with the link to its card; a `#block` link marks that block too; Escape clears; pointing at or focusing a box previews its lines. With script the map draws one block's lines at a time; without it, every line. Logic in `js/lib/map.js` (unit-tested). |
| `js/lib/*.js` | Pure logic of the interactive figures, no DOM (unit-tested): `seed-tree.js` (covers of complete and truncated trees), `monomial.js` (the toy identification round over `F_7`), `keccak.js` (SHA-3 and SHAKE), `challenge.js` (fixed-weight challenges), `gf2n.js` (binary-field multiplication), `aes.js` and `nist-drbg.js` (AES-256 and the NIST harness's CTR_DRBG, its draws per test), `toy-scheme.js` (Assay's toy scheme from its harness self-test), `security-level.js` (Assay's `Term.Within` and `Bound.Meets` on exact integers). |
| `js/figures/*.js` | Each interactive figure's drawing and input, exporting `mount(figure)`. |
| `js/lib/say.js` | The words a figure writes, in the page's language: `say('…')` and `sayCount(n, '…', '…')`, with the English text as the key. |
| `js/i18n/<dir>.js` | Those words in one language, written by the build from `content/i18n/`; loaded only by a translated page that shows an interactive figure. |

`package.json` exists only to mark `.js` files as ES modules for Node; the site
has no dependencies.

## 3. Common changes

### Edit a hand-written page

Edit `content/pages/<name>.html`. The first lines are front matter:

```html
<!-- title: What the page is, in words a reader searches for — Assay -->
<!-- description: One or two sentences for search results. -->
<!-- nav: how -->            (start | schemes | concepts | how: the nav item to mark; overview or none marks nothing)
```

The rest is the page body, inside `<main>`. Three placeholders are filled by
the build:

- `<li data-claim="id"></li>` inside `<ul class="claims">`: an Assay result
  from `content/assay.json`, with its status chip and links;
- `<!-- schemes:cards -->`: a card per scheme manifest;
- `<!-- figure:NAME caption text -->`: the diagram `content/figures/NAME.json`.
- `<!-- icon:NAME -->`: an icon of the site's set, beside words that say the
  same (it is decoration: hidden from assistive technology).

Then `node scripts/build.mjs` and commit the source and the output together.

Links in a page body are relative (`schemes/index.html`), so the site works
under any path. `content/pages/404.html` is the exception the build handles:
GitHub Pages serves it in place of a missing page at any depth, so the build
writes its links from the site's absolute path (`/…`, from the
address in `content/site.json`) and marks it `noindex`. Every other page gets Open Graph
metadata and is listed in `sitemap.xml`.

### Translate a page, add a language

See [`TRANSLATIONS.md`](TRANSLATIONS.md). The English text is the key of its
translation, so changing an English sentence shows the new sentence in English
on the translated pages until it is translated again; the build says nothing
about it, `node scripts/translations.mjs` does. A word the build writes itself
(a heading, a label) goes through `t()`, a count through `plural()`; a word an
interactive figure writes goes through `say()` or `sayCount()`.

### Search results

What a search engine or a link preview shows comes from each page's title and
description: the front matter of a hand-written page, and the optional
`search` field (`{ title, description }`) of a map, manifest or concept.
Write them for someone who does not know this site: the scheme's or idea's
full name first, the words people search for, and nothing the page does not
say. The build adds " — Assay" to a `search` title. `site.test.mjs` holds every
page to a title of at most 65 characters and a description of 70 to 160, each
unique, and to the words people search for ("post-quantum", "cryptography",
"signature", "scheme") both there and in the page's text; the footer adds the words a beginner
searches for ("explained simply", "plain English", "for beginners"). There is no
`keywords` meta tag: search engines ignore it.

The build also writes each page's canonical address (`…/schemes/`, never
`…/schemes/index.html`), marks up breadcrumbs as schema.org microdata (a
JSON-LD block would be an inline script) and lists every page in `sitemap.xml`,
without dates, since a rebuild changes files whose text did not change.

Crawlers read `robots.txt` only at the root of a host, where this site's is,
and find the sitemap through it. `googleVerification`
in `content/site.json` is the token that proves ownership to Google Search
Console; keep it, or the property loses its owner. Submitting the sitemap in Google Search
Console and Bing Webmaster Tools gets it read sooner and shows what is
indexed.

### Change a script or the stylesheet

Edit the file, then run `node scripts/build.mjs`: it recomputes the versions
and rewrites the `?v=` stamps in every page and in the import specifiers of
every module that reaches the changed file (`import … from '../lib/svg.js?v=…'`).
Commit the stamps with the change; `build.mjs --check` fails on a stale one.
Write a new relative import without a stamp and let the build add it.

### Edit or add a scheme page

Edit `content/schemes/<id>.json`, or add one; the format is in
[`SCHEME_MANIFEST.md`](SCHEME_MANIFEST.md). The build rejects a manifest that
does not pass its checks and says why. Build, check, commit.

### Edit or add a map

Edit `content/maps/<id>.json`, or add one. The format is in
[`MAP_FORMAT.md`](MAP_FORMAT.md). The build joins the map with its evidence
and refuses it if a goal or edge cites a claim that does not exist or is not
grounded, or if the map states more than the evidence supports. Each verdict
comes from the evidence; never write one in the text. A scheme map is drawn
as the scheme's page (`schemes/<id>.html`); keep box titles short, since the
build refuses a word wider than a box on a phone. Run the browser probe after
changing a map.

A scheme page leads with pictures. To make one picture-led, as FAEST's is:

1. **Give every block a `figure` and an `icon`.** The figure is the
   mechanism: what goes in, what is done, what comes out. Start from a
   `scene` (rows of things held, one operation, or something sent between two
   columns), 280 pixels wide, with at most three words in a label; use a
   `tree` or a `tape` where the block is a tree or a string. Write the
   `description` as the full text alternative. Draw only what the block's
   plain and precise text already say, or what the specification section in
   `specRef` says; if unsure, draw less.
2. **Write the `story`**: acts (make keys, sign, verify), each a few steps of
   one figure and two or three sentences, naming the blocks that do the step.
   Add an `analogy` only where it is accurate, and `exact` for the precise
   statement.
3. **Add the `anatomy`**: give the size checks of the scheme their `parts`
   (`scripts/lib/checks.mjs`, with a test against the published table), then
   label the parts in the map.

`node scripts/build.mjs` refuses a label that does not fit its box and says
by how much. Look at the result at 390 and 1280 pixels, in both themes, and
run the browser probe.

The map of Assay (`content/maps/assay.json`) is drawn as `how-it-works.html`.
Its blocks own Assay's modules and files (`owns`), so the build also refuses
a module that declares something and no block owns, and a `uses` edge the
imports do not show. Its edges come from `content/derived/assay.json`: to
change them, change the blocks' ownership, not the edges.

### Edit or add a concept page

A concept page (`content/concepts/<id>.json`, format `assay-web/concept@1`)
explains one idea several schemes share, and a scheme block links to it with
`"concept": "<id>"` (manifest format 1.1). Concepts are written by this site's
maintainers, not submitted, and cite only the claims of `content/assay.json`,
by id. Fields, checked by `checkConcept` in `scripts/lib/schema.mjs`:

- `id`, `order` (position in the list), `title`, `summary`, optional `intro`
  and `limits` (text blocks), and optionally `icon`, one of the site's icons
  (`scripts/lib/figures/icons.mjs`), shown beside the title and on the
  concept's card in the lists.
- `references`: the sources the precise layers follow, by key, each with
  `label` (short, shown in the source line), `title`, `date` (`YYYY`, `YYYY-MM` or
  `YYYY-MM-DD`), an https `url` and optionally `version`.
- `search`: optional title and description for search results ("Search
  results" above).
- `sections`: like scheme blocks (`id`, `title`, `status`, `plain`,
  `precise`, `figure`, `interactive`, `claims`, `reviewed`). A written section
  has a `specRef` that names its references as `[key]`, for example
  `"[fips197] §4.2"`; the page links each key to its reference, and the build
  refuses a key the page does not list.
- A section may also have a `lead`, the section in one plain sentence (text
  with marks, at most 200 characters once drawn, and no status word: a status
  belongs to the claims the section cites), and a `figureCaption` under its
  figure (it needs a `figure`). Every section of the site's own concept pages
  has a lead and a figure, and `concepts.test.mjs` holds them to that.
- `provenance`: `author`, and optionally `reviewed` for the whole page.

A concept page is picture-led like a scheme page (plan §0.1). Under the title
a row of jump links names the numbered sections. Each section is a card that
reads in this order: its number and title, the lead, the picture (the
`figure`, then the `interactive` figure if it has one) beside the plain text
from 60rem and above it on a phone, the precise text behind its fold, and
what Assay proves or checks about it. A picture shows only what the section's
text or its cited source says; a worked example in a figure (a product of two
bytes, a count of challenges) is computed, and its description says the same
in sentences. Keep a plain paragraph to a few sentences: split a long one at
a sentence boundary rather than rewrite it.

The page lists the scheme blocks that build on it, and `check-reviews.mjs`
holds its review records to their text as for a scheme block (a new edition
of a reference is a change).

### Cite an Assay result

1. Add an entry to `content/assay.json` under `claims`: `status` (from Assay's
   `docs/API_SURFACE.md`, never stronger), `module`, the fully qualified
   `declarations`, and a one-sentence `statement` that names any assumption.
   List under `definitions` any cited name the table calls a definition, and
   under `supporting` any cited name that is not in the table at all.
2. `ASSAY_DIR=../assay node scripts/ground.mjs --write` (or without
   `ASSAY_DIR` to clone at the pinned commit) checks the declarations exist,
   checks each status against Assay's API table at the pinned commit
   (`scripts/lib/api-surface.mjs`: a chip stronger than the table, or a name
   missing from it and not `supporting`, fails), and records each
   declaration's line and the table's own status words (`surface`, shown
   beside the chip when they say more than it, such as "Proved (worst
   case)"). Without `--write`, a recorded line or wording that no longer
   matches fails.
3. Cite it from a page (`<li data-claim="id"></li>`) or a manifest block
   (`"claims": ["id"]`), then build.

### Move the Assay pin

Start from the pin report: `node scripts/pin-report.mjs` lists, for every
cited declaration, what differs between the pin and Assay's `main` (gone or
moved, status no longer matching the table, the table's wording, the
statement up to `:=`). `.github/workflows/pin-report.yml` runs it every Monday
and keeps one open issue, *Assay pin report*, up to date; it never pushes.

Then change `assay.commit` in `content/assay.json`, run
`scripts/ground.mjs --write` against the new commit, and re-read every claim
the report lists against the new statement and Assay's `docs/API_SURFACE.md`
at that commit. Run `node scripts/ingest.mjs` too: it rewrites
`content/derived/assay.json` from the new commit, and the build then refuses
the Assay map if a new module belongs to no block, an import crosses blocks
the map does not expect, or a gate step the map cites did not run. The new
commit needs a finished run of Assay's gates; the ingest reads its results.
Build and commit. A reviewed block whose cited claims changed
needs a new review (below).

### Read a scheme repository

```bash
node scripts/ingest-scheme.mjs OWNER/REPO COMMIT                 # the report, to standard output
node scripts/ingest-scheme.mjs OWNER/REPO COMMIT --out snap.json --report report.md
node scripts/ingest-scheme.mjs OWNER/REPO NEWCOMMIT --previous snap.json   # with what changed
node scripts/ingest-scheme.mjs --dir PATH --repository OWNER/REPO          # a local copy, offline
```

The repository is fetched anonymously, so only a public one can be read; no
Lean is built and none of its code runs. The report lists, at that commit:
what to fix first (pins that disagree between `lakefile.lean`,
`lake-manifest.json` and the gates workflow, a toolchain other than Assay's,
a declaration the API table lists that is not declared, a frozen headline the
table omits, a gate that failed in the run at the commit, a recomputed check
that fails); the scheme contract as `docs/PLAN.md` states it; each headline
declaration with its status and the hypotheses its statement names; what is
missing (no proved theorem, *Statement only* rows, functions tested only,
no parameter sets, no differential tests); the gates' results; and, with
`--previous`, a moved pin, removed declarations, weakened statuses and
changed statements. It never says a scheme is secure, and a missing proof is
missing, never a failure. In GitHub Actions it is also written to the job
summary. Reading Lean as text is approximate (plan §5, decision D1):
hypotheses are the statement's `h`-named binders, and a statement is its text
up to the body.

### Review a submission

A submission adds a pointer, a snapshot and a map with one id
([`SUBMISSIONS.md`](SUBMISSIONS.md)). CI's `submissions` job fetches the
repository anonymously, fails if the snapshot is stale, and writes the
author's report to its summary; the reports and a preview of the built site
are the run's `submission-preview` artifact. Read the map against the
specification (each written block's `specRef`) and the snapshot: the blocks'
modules, the edges the imports give, each goal's evidence. Add a review
record only once the text is right.

```bash
node scripts/submissions.mjs --check --reports /tmp/reports   # what CI runs
node scripts/submissions.mjs --write --only ID                # after the pointer's commit moves
```

### Review a block, record a correction

Review a written block against the checklist in
`.github/pull_request_template.md` (the specification section it cites, the
notation, what each theorem says and assumes). Then record it on the block:

```json
"reviewed": { "by": "Adam", "date": "2026-12-16", "commit": "<the commit you read>" }
```

or as `provenance.reviewed` for the whole page. `scripts/check-reviews.mjs`
(in CI, with full history) fails when the block, or a library claim it cites,
differs from its text at that commit, so a later edit cannot keep an old
review: re-read and record the new commit, or remove the record. Recording a
review, a correction or a new line number is not a change to the text.

A correction to published text goes in the manifest's `errata`
(`{ date, block?, text }`), shown in the page's *Corrections* section.

### Add a diagram

Prefer a declarative figure (`content/figures/*.json` for pages, `figure` in a
manifest block): the renderer gives it a text alternative, theme colours, a
legend of the roles it uses and a sideways-scrolling frame on phones, and the
checks catch text too wide for its box. Pick the type from the figure gallery
(`content/pages/figures.html`; the types are listed in
[`SCHEME_MANIFEST.md`](SCHEME_MANIFEST.md#diagrams)); only `flow` needs
coordinates. Roles colour the boxes: `secret`, `public`, `hash`, `proof`,
`neutral`. A page shows a figure with `<!-- figure:NAME caption -->` and its
JSON with `<!-- figure-source:NAME -->`; `NAME` may include one folder
(`gallery/tree`).

### Add a figure type

Write `scripts/lib/figures/<type>.mjs` exporting `check(spec, where)` (a list
of problems), `size(spec)` and `draw(spec, id)`, using the helpers in
`figures/common.mjs`; register it in `FIGURE_TYPES` in `figure.mjs`. Put every
box with text in a `<g class="dg-node">` whose first child is its `<rect>`, so
the probe can measure the text against it. Add a gallery example
(`content/figures/gallery/<type>.json` and a section of `figures.html`), its
tests in `figure.test.mjs` (refusals, escaping of every string), its CSS
classes with a `forced-colors` rule, and the type to `SCHEME_MANIFEST.md`.

### Add an interactive figure

1. Put the logic in `js/lib/<name>.js` with no DOM, and test it in
   `scripts/test/`.
2. Draw it in `js/figures/<name>.js`, exporting `mount(figureElement)`. Build
   nodes with `js/lib/svg.js`; give controls labels and keyboard support; keep
   a live text readout so the figure has a text equivalent.
3. Register it in `FIGURES` in `js/app.js` and in `INTERACTIVE` in
   `scripts/lib/schema.mjs`. Manifests can only name figures in that table.
4. Add its behaviour to `scripts/smoke.mjs`.

## 4. Rules the checks enforce

- **No HTML from content.** Text goes through `markup.mjs`; nothing is copied
  into a page unescaped. Links are `https:` or same-site pages and anchors.
- **No HTML sinks at run time.** No `innerHTML`, `insertAdjacentHTML`,
  `document.write`, `eval` or `new Function`; the CSP's Trusted Types setting
  would make them throw anyway. No `fetch`: `connect-src` is `'none'`.
- **No inline script, style or event handler**, and no `style` attribute: the
  CSP forbids them. Set a size from script through `element.style` (CSSOM),
  which the CSP allows.
- **Same-origin subresources only.** No CDN, font host or analytics.
- **External links** carry `rel="noopener noreferrer"`. GitHub links go only to
  Assay, this repository, or a source a manifest declares.
- **Nothing about private repositories.** A page never names, links or
  describes a scheme model kept in a private repository. The test refuses any
  `assay-<name>` other than `assay-web` and `assay-gates`, and a submitted
  repository's own `owner/name` (public, since the ingest reads it
  anonymously).
- **Content is read strictly.** Every JSON file under `content/` passes the
  strict reader (`content-json.mjs`) before any format check: 256 KiB
  (2 MiB for a snapshot), no duplicate key, no control, bidirectional or
  invisible character in any key or value.
- **Status is Assay's.** A claim's status is the one Assay's API table gives,
  and a security statement names its assumption.
- **Verdicts come from evidence.** A map's text never states a status. A goal
  fails only on a published refutation, a failing recomputed check or a
  failing cited test, never because a proof is missing.
- **A translation changes words only.** Its numbers, code, formulas, links,
  tags, names and placeholders are its source's, and its labels fit the figures.
- **Contrast.** Text tokens reach 4.5:1 on every surface in both themes.

## 5. CSS conventions

- Mobile first: base rules are the phone layout; `min-width` queries widen it.
- Left and right are written as `inline-start` and `inline-end` (or `start` and
  `end`), so a right-to-left page mirrors by itself. The exceptions for Arabic
  and for scripts without capitals are together under "Languages".
- Every colour is a token at the top of `css/assay.css`. The dark theme is
  written twice (system preference without a choice, and the explicit choice);
  the contrast test fails if the two blocks differ.
- Grids use `minmax(0, 1fr)`; a `1fr` track never shrinks below its widest
  word and pushes the page sideways.
- A responsive override needs at least the specificity of the rule it
  overrides; media queries add none.
- A new state indicator needs a `forced-colors: active` rule.
- Diagrams are drawn at their own size and scroll sideways on narrow screens;
  they never shrink below a legible width.
- Maps: each line has the colour of the block it starts from (`--mc0` to
  `--mc7`, 3:1 on the lanes and boxes in both themes); that block carries the
  colour as a stripe. The line's type stays in its dash pattern, and focus or
  the pointer lights a block's lines, so colour is never the only cue. Lines
  meet a box at points spread across its side (`map-layout.mjs` `ports`).
- The header holds the logo, the navigation and the theme switch (an icon,
  last in the row) and nothing else, in one row at every width. A control
  for one page goes on that page (the reading level, in the page head,
  above everything it opens).
- A control that needs script is in the markup without `hidden` and shown by
  a `.js` rule (`js/theme.js` sets the class before first paint), so the page
  does not shift when the scripts load; `@media print` hides it.
- Figures are drawn for a phone: the `scene` and `tape` types are 280 pixels
  wide by default, and so are a `tree` of eight leaves and a `matrix` of
  eight narrow columns with a short row label, so they fit a 320-pixel
  screen at 1:1; the probe checks that they do not scroll there. A table of
  a few long cells takes the class `stacked` and a `data-label` on each
  cell, and reads as one card a row on a phone. Beside text, a figure sits in a column of its own from
  56rem to 60rem up, and above the text below that.
- Collapsibles: every `<summary>` is styled once, site-wide, as a control:
  outline, chevron, "Show" or "Hide", hover and focus states. Do not restyle
  one as a heading.

## 6. Tests

```bash
./scripts/check.sh            # unit tests, build --check, node --check (no network)
node scripts/ground.mjs       # cited declarations exist at their pinned commits (network)
node scripts/serve.mjs &
node scripts/smoke.mjs        # browser probe, against the local server
```

`scripts/test/` holds the unit tests (Node's built-in runner):

| Test | Holds |
| --- | --- |
| `markup.test.mjs` | Escaping; the markup constructs; refused link schemes. |
| `figure.test.mjs` | Every figure type: its gallery example passes and draws inside its size, its refusals (fit, ranges, truncation, upward imports), legends from the roles used, escaping of every string; no class a figure writes text with is left unfilled by the stylesheet. |
| `lean.test.mjs` | Namespace-aware declaration lookup; a declaration's statement up to its body. |
| `api-surface.test.mjs` | Reading Assay's API table in all its shapes; an overstated chip, a missing or misfiled name, an unlisted definition each fail. |
| `reviews.test.mjs` | A review holds while its text is unchanged and fails when the block (or a concept section) or a claim it cites changes. |
| `seed-tree.test.mjs` | The seed-tree cover, against Assay's three facts, on every leaf set of every tree of 1 to 12 rounds, complete and truncated; the cover sizes the concept page quotes. |
| `monomial.test.mjs` | The toy identification round: completeness for every secret and nonce on small codes, special soundness for every pair of accepted answers (a sample of secrets), uniform responses, the toy's orbit and stabiliser sizes, the figure's provers. |
| `keccak.test.mjs` | SHA3-256, SHAKE-128 and SHAKE-256 against Node's, at every length around the block boundaries, and FIPS 202's empty-input values. |
| `challenge.test.mjs` | `C(t, w) · n^w` against enumeration; the count against the example map's column; the expansion's weight and range. |
| `verdict.test.mjs` | Every combination of evidence against the verdict rules; qualifiers, assumptions, warnings. |
| `checks.test.mjs` | Recomputed checks: the example map's figures, the exact boundary at `2^λ`, refusals. |
| `map.test.mjs` | The map format and its join: each contradiction refused, verdicts and outline on a fixture; a story's and an anatomy's refusals; an anatomy's lengths against the size checks. |
| `map-layout.test.mjs` | Every layout of the example map (`scripts/test/fixtures/example-map.json`): boxes inside and apart, text inside boxes, edges from box to box and never under a box between; the page's structure (cards closed, the map after them, one text per block for its focus); the scheme pages (story, anatomy, a picture for every block) and the page of Assay (story, a picture for every part); focus logic. |
| `concepts.test.mjs` | Every concept page passes its checks; its refusals (unknown claim, unlisted reference, missing source, unknown icon, a lead too long or with a status word, a caption without a figure); every section has a lead and a figure; the built page's order (lead, picture, text), its jump links and the pictured cards of the lists; `concept` only in manifest 1.1 and only for a page that exists; the links both ways in the built pages. |
| `gf2n.test.mjs` | FIPS 197's examples, the whole `F_{2^8}` table against a slow reference, inverses, the steps the figure shows. |
| `nist-drbg.test.mjs` | AES-256 against FIPS 197's appendices A.3 and C.3; the harness's seed and message of test 0, which every NIST signature file shares and Assay's self-test checks; the toy scheme's keys, signatures and refusals. |
| `scheme-ingest.test.mjs` | The scheme ingest on the template fixture (its pins, modules, table, contract), the committed report, and in-memory variants: disagreeing pins and toolchain, statuses with named hypotheses and the freeze, missing declarations, failing gates and checks, drift, parameter sets, the parsers alone. |
| `security-level.test.mjs` | `Term.Within` at its boundary, `Term.bits`, `Bound.Meets` and its slack, `Category.bits`, the quantity parser, and fixed-weight challenge terms against their categories. |
| `site.test.mjs` | Every built page: the CSP, no inline code, links and anchors resolve (the 404 page's from the site root, every other page's relative), unique ids, no private repository names, claim statuses, no stale output, runtime scripts free of sinks, every asset URL carrying its current version, the sitemap, social metadata, titles, descriptions, canonical addresses and breadcrumbs, a page and its translations naming one another, the published file list. |
| `assets.test.mjs` | Version stamps on every specifier form; versions following the import graph; cycles refused. |
| `workflows.test.mjs` | Actions pinned by commit, no stored token, no `pull_request_target`, no secret read, timeouts; the deploy's guards; the submissions job. |
| `submission.test.mjs` | The strict reader on every content file and its refusals; the pointer and its links to its map and snapshot; the draft of a fixture repository with a module added (blocks, ownership, suggested goals, no status word, budgets); the join of a scheme map with its snapshot and each mismatch it refuses; module titles shown without links. |
| `fuzz.test.mjs` | Seeded fuzzing: the inline markup and text blocks on hostile text (no element, attribute or link it did not earn), the map renderer on overlays with hostile text (refused, or drawn safely), and the strict reader against `JSON.parse` on mutated content. |
| `i18n.test.mjs` | Translations: what a language may not change (each refusal), plural forms, texts with no translation shown in English and reported, pages translated run by run, links to pages a language lacks, scenes mirrored for right-to-left; the words of the interactive figures, read from their modules and written per language. |
| `contrast.test.mjs` | Token contrast in both themes. |
| `weight.test.mjs` | Script budgets, counting each module with its static imports: the pages' own scripts (theme, app, the map's focus) under 16 KiB; each built page's first load, with the figures it shows outside any layer, under 32 KiB (a figure inside a layer loads when the layer opens); the map's focus under 8 KiB; each interactive figure under 24 KiB; the figures' words in one language under 10 KiB. Page budgets by kind, as served and compressed: a map page (a scheme, Assay) under 304 KiB and 46 KiB, a concept page under 47 KiB and 10.25 KiB, the figure gallery under 80 KiB and 14 KiB, any other page under 38 KiB and 8 KiB, a translated page under 52 KiB and 10 KiB and a translated concept page under 62 KiB and 12 KiB (Hindi takes three bytes a letter); the stylesheet under 56 KiB. A page draws each icon and arrowhead once and its anatomy for one parameter set. |

The browser probe needs Playwright: `npm install --no-save playwright-core`
and set `SMOKE_CHANNEL=chrome` to use an installed Chrome, or use a global
`playwright` install. It checks each page at 320, 390 and 1280 pixels, in both
themes, without JavaScript and in forced colours (390 and 1280), for a first-paint layout shift under 0.02, console errors, requests leaving the
origin, sideways overflow (with every *Precisely* layer open), diagram text
outside its box or its drawing or on top of other text, and any
asset requested without its version or answered
with an error, a map's layout wider than its frame or its text outside its
boxes, in forced colours that an expandable section keeps its outline and a selected box stands out, prints three map pages (every block, every act of a story, every layer and every line of the map prints; the header and hint do not), then loads two missing pages (one nested) to check the 404 page
is styled and links back into the site, and exercises the map (one Tab stop, the arrow keys moving it, Tab leaving the map; every box named with its evidence and described by its connections, the map by the keyboard hint; every card showing and no line drawn at the start; a box selected in place, with its lines drawn, its neighbours lit and what it is under the map; the link from there opening the card, and the card's link back selecting the block; pointing at a box drawing only its lines; a collapsible showing its chevron and "Show"; a closed card's sentence within three lines and its layers closed; an open card taking its row; Escape, the arrow keys, Enter, a link to a goal;
every edge inside the drawing and off the lanes' titles; on the
Assay map, a link into a block's layer and the gates' results),
a scheme page (the story's tabs, "Next" and a link to a step; the anatomy's chooser drawing another parameter set from the page's data, named, captioned and inside its frame; a picture in every block), the other scheme page and the page of Assay (story, chooser, pictures), every concept page (a lead and a drawn picture in every section, every figure text painted, jump links that lead somewhere) and the lists (an icon on every card), the header (the logo and the navigation alone, one row, four entries that fit at 320 pixels in every language), the language menu (it opens over the page, every language can be tapped, each leads to the same page), Arabic running from the right, the interactive figures in Spanish, Chinese and Arabic (their words translated, inside a phone's screen), the page without script (every act, every line of the map, no control that needs script),
the reading-level switch, the theme toggle and every interactive figure: the
seed tree (complete and truncated), the identification round (an honest prover
always passes, a cheater about half the time), Fiat–Shamir (a flipped bit
changes the digest; the default parameters' count), the binary field (FIPS 197's
examples), the known-answer test record (test 0 matches the NIST files) and
the security-level check (a term added and removed).

## 7. Continuous integration

`.github/workflows/ci.yml` runs `check.sh`, `ground.mjs` (with the status
cross-check), `ingest.mjs --check` (with the workflow's read-only token, for
the GitHub API), `check-reviews.mjs` and the browser probe on every push and
pull request; its `submissions` job runs `submissions.mjs --check` and, on a
pull request, keeps the authors' reports and a preview of the site as an
artifact. `.github/workflows/pin-report.yml` files the weekly pin report. Actions are pinned by commit, the checkout
keeps no token, and Playwright is downloaded at test time, not committed.
`.github/CODEOWNERS` asks a maintainer to review changes to `content/`,
`scripts/`, `js/`, `css/` and `.github/`.

## 8. Deployment

The site is published at <https://assay-it.org/>, a custom domain set in the
repository's Settings → Pages; its address under `swva-technologies.github.io`
redirects there. `url` in `content/site.json` must name the same address: the
canonical links, the sitemap, `robots.txt` and the 404 page's links are made
from it. (A `CNAME` file does nothing here: GitHub ignores it when a workflow
deploys.)

`.github/workflows/pages.yml` deploys. It runs when CI completes, and only for
a successful CI run of a push to this repository's `main`; it checks out the
exact commit CI checked, copies the published files into `_site`
(`scripts/stage.mjs`, from the list in `scripts/lib/publish.mjs`) and deploys
them with GitHub's Pages actions. Sources, docs and scripts are not published.
The repository setting it needs: Settings → Pages → Source: **GitHub Actions**.

Every asset URL carries its version, so a reader never gets new HTML with an
old stylesheet or module from a cache (GitHub Pages caches for ten minutes).
GitHub Pages cannot send response headers, so the CSP is a `<meta>` tag;
`frame-ancestors` cannot be set that way (the site changes no state, so
framing has nothing to hijack).

The social preview `social.png` is drawn by `node scripts/social-image.mjs`
(needs Playwright) and committed; the test checks its size against
`content/site.json`. Redraw it when the design changes.

## 9. Troubleshooting

- **A page shows unstyled or the figure does not appear**: the files were
  opened from disk. Serve them over HTTP.
- **`build.mjs --check` fails**: a source changed without rebuilding. Run
  `node scripts/build.mjs` and commit the output.
- **`ground.mjs` fails with "not declared"**: the declaration was renamed or
  moved at the pinned commit, or the name is not fully qualified. Check the
  module at that commit.
- **A page loads without its stylesheet or scripts locally**: the server was
  started before a build, or the page is served from another path. Restart
  `node scripts/serve.mjs` and open <http://127.0.0.1:4180/>.
- **The smoke probe cannot find Playwright**: install `playwright-core` without
  saving it (`npm install --no-save playwright-core`).
