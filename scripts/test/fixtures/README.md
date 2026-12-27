# Test fixtures

`assay-example/` is a scheme repository made from Assay's template, holding no
scheme, so the scheme ingest and the feedback report
(`scripts/ingest-scheme.mjs`) are tested on the real layout of a submission:

```bash
# in a checkout of swva-technologies/assay at c7177970860fec49499cc9cbac7764fad8b4331d
scripts/new_scheme_repo.sh Example DEST --rev c7177970860fec49499cc9cbac7764fad8b4331d
```

Then `CLAUDE.md` and `AGENTS.md` were removed: they are the template's guidance
for agents working in a scheme repository, and here they would read as
guidance for this one. Nothing else was changed. The tests add files to an
in-memory copy (a theorem, table rows, a changed pin) rather than editing
these.

`assay-example.report.md` is the report for the fixture as it is, offline:

```bash
node scripts/ingest-scheme.mjs --dir scripts/test/fixtures/assay-example --repository example/assay-example
```

`example-map.json` is a neutral map and `example-manifest.json` a neutral
scheme manifest: they describe no real scheme, and hold the shapes the map and
manifest tests need now that every published scheme is a map.
