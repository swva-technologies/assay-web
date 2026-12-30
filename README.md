# assay-web

A static website that explains post-quantum signature schemes visually, block
by block, and shows what [Assay](https://github.com/swva-technologies/assay)
(machine-checked cryptographic reference specifications in Lean 4) proves or
checks about each block.

- **No runtime dependencies.** HTML, CSS and ES modules served as files. No
  framework, bundler, CDN, web font or third-party request.
- **Strict by default.** Every page carries a CSP with `default-src 'none'`,
  Trusted Types required with no policy, and no inline script or style.
- **Mobile first and accessible.** Works without JavaScript; figures have text
  alternatives; light and dark themes; reduced motion and forced colours.
- **Content is data.** Each scheme page is built from a JSON map
  (`content/maps/<id>.json`) or manifest (`content/schemes/<id>.json`) through
  an escaping text markup and a declarative diagram renderer, so scheme
  authors can submit pages safely.
- **Seven languages.** English, and machine translations into Chinese, Hindi,
  Spanish, Arabic, French and Portuguese, page by page, each labelled and linked
  to its original. See [`docs/TRANSLATIONS.md`](docs/TRANSLATIONS.md).
- **Every cited result is grounded.** A citation names a Lean declaration at a
  pinned commit of a public repository; `scripts/ground.mjs` checks it exists,
  and `scripts/ingest.mjs` reads Assay's modules, imports and CI results there.
- **Open to scheme authors.** `scripts/draft-map.mjs` drafts a map of a
  scheme from its public reference repository (made from Assay's template);
  CI reads the repository on every submission and reports what it proves,
  under which assumptions, what it tests and what is missing. See
  [`docs/SUBMISSIONS.md`](docs/SUBMISSIONS.md).

## Quick start

Requires Node.js 22 or later; nothing to install.

```bash
./scripts/check.sh                       # tests, content checks, build drift
node scripts/build.mjs                   # content/ → HTML (commit the output)
node scripts/serve.mjs                   # http://127.0.0.1:4180/
```

Published at <https://assay-it.org/> from `main`,
after CI passes.

See [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) for the full workflow, and
[`docs/MAP_FORMAT.md`](docs/MAP_FORMAT.md) for the map format, and
[`docs/SUBMISSIONS.md`](docs/SUBMISSIONS.md) to submit a scheme.

## Layout

```
index.html, start.html, how-it-works.html,
figures.html, 404.html,
schemes/, concepts/, sitemap.xml,
robots.txt                              built files (generated; committed)
zh/, hi/, es/, ar/, fr/, pt/            the translated pages (generated; committed)
content/i18n/         the languages, and each one's translations
content/pages/        hand-written page bodies
content/schemes/      manifests for schemes without a map (none at present)
content/concepts/     one page per idea several schemes share
content/figures/      diagrams for hand-written pages, and the gallery examples
content/maps/         maps: SDitH, FAEST, SLH-DSA, LMS, and Assay itself (the how-it-works page)
content/derived/      source and CI at a pinned commit: Assay's, and each submitted repository's (generated)
content/submissions/  one pointer per submitted scheme: its public repository and commit
content/assay.json    the Assay commit pinned and the results cited from it
content/site.json     the published address and the social preview
css/assay.css         the one stylesheet (tokens, layout, components, diagrams)
images/               Assay's logo, light and dark (favicons at the root)
js/                   runtime: theme, reading level, tabs, the map's focus, interactive figures
scripts/              build, grounding, checks, local server, browser probe (Node, no deps)
docs/                 development guide, manifest and map formats, plan
```

## Status

The how-it-works page is a map of Assay itself: each part with its goals and
the verdict their evidence supports, its edges and layering checks read from
Assay's source and CI at the pinned commit. SDitH and FAEST are maps of their
building blocks, each following its version 3.0 specification; SLH-DSA follows
FIPS 205, LMS (with HSS) RFC 8554 and RFC 9858, UOV its version 3.0 and MAYO its
round-3 specification. All six pages are
picture-led throughout: the scheme as a story in a few acts, its keys and a
signature drawn to scale for any parameter set, and a figure
for every block. The page of Assay tells how a scheme is checked in pictures
and has a figure for every part. "Start here" explains signatures for a
reader with no background. Shared concepts (group actions, Fiat–Shamir, seed
trees, hash chains, Merkle trees, oil and vinegar and more) have pages with a one-sentence lead and a
picture for every section, some with figures to try. The plan for the full app is
[`docs/planning/PLAN_2026-12_ASSAY_WEB.md`](docs/planning/PLAN_2026-12_ASSAY_WEB.md).

## License

GNU GPL v3; see [`LICENSE`](LICENSE).
