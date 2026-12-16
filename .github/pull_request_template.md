## What changes

<!-- One or two sentences. Name the pages and blocks touched. -->

## Content checklist

For every block whose text changed (docs/planning/PLAN_2026-12_ASSAY_WEB.md §3):

- [ ] Every sentence of *Precisely* matches the cited section of the specification version the page names (`specRef`).
- [ ] Notation is the specification's, or the difference is stated.
- [ ] Each claim says no more than its theorem: its hypotheses, the problem it bounds by, the model (random oracle, ideal VOLE).
- [ ] Where the specification, the reference code and Assay's model disagree, the page says which it follows.
- [ ] The plain text is true, only less detailed.
- [ ] Nothing names, links or describes a scheme model kept in a private repository, or an unpublished finding.
- [ ] Review records: a reviewed block whose text changed is re-reviewed (new `commit`) or its `reviewed` is removed; corrections to published text are listed under `errata`.

## Checks

- [ ] `./scripts/check.sh`
- [ ] `node scripts/ground.mjs` (when citations or the Assay pin changed)
- [ ] Browser probe (`node scripts/serve.mjs` and `node scripts/smoke.mjs`) when CSS, `js/`, figures or page structure changed
