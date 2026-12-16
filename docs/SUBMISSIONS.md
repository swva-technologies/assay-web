# Submitting a scheme

A scheme's author can add their scheme to the site as a map of its building
blocks ([`MAP_FORMAT.md`](MAP_FORMAT.md)), backed by a **public** reference
repository made from Assay's template (`scripts/new_scheme_repo.sh` in
Assay). The machine reads the repository and proposes; the author writes;
a maintainer reviews against the specification and the repository.

## 1. Draft

With the repository public and a commit to describe:

```bash
node scripts/draft-map.mjs OWNER/REPO COMMIT --id ID --contact @handle \
  --title "Name" --spec-title "Title of the specification" \
  --spec-version 2.0 --spec-date 2025-02-07 --spec-url https://…/spec.pdf
```

It writes three files with the same id, and prints notes:

| File | What it is |
| --- | --- |
| `content/submissions/ID.json` | The pointer (below) |
| `content/derived/ID.json` | The repository read at the commit (`assay-web/scheme-derived@1`): its modules, imports and declarations, its API table and headline freeze, its parameter sets, its pins, and how its gates ended in its CI at that commit. Generated: never edit it. |
| `content/maps/ID.json` | The draft map: one block per part of the library (the namespace below its root), owning that part's modules, every block an outline; a parameter table when the records can be read |

The notes list, for each block, the theorems your API table puts there, with
their statuses and the hypotheses they name: the goals the machine suggests.
Below them comes the feedback report, the same one CI writes.

## 2. Write

- Replace every text that starts with `To write:`. The build refuses the map
  while one is left, and names each.
- Regroup the blocks into the scheme's building blocks, as the specification
  draws them. Each block owns its modules (`owns`); every module that
  declares something belongs to a block, and the edges between blocks come
  from the imports, never from the map.
- Check each block's kind: the draft guessed it from the module's name.
- Write each block's purpose, and for a written block its plain and precise
  layers and the sections of the specification they follow (`specRef`).
- State the goals as properties, in words. A goal never says "proved" or
  "verified": its verdict comes from the evidence it cites.

Run `node scripts/build.mjs` and read your page under `schemes/` with
`node scripts/serve.mjs`.

## 3. Open the pull request

The pull request adds the three files and the built pages. CI:

- checks every file as untrusted data (below);
- runs `node scripts/submissions.mjs --check`: fetches the repository with
  no credentials at the pointer's commit, fails if the snapshot is not what
  the repository says there, and writes your feedback report to the job's
  summary;
- keeps the reports and a preview of the built site as the run's artifact
  (`submission-preview`).

A maintainer then reviews the map against the specification and the
snapshot. To describe a later commit, change the pointer's commit and run
`node scripts/submissions.mjs --write --only ID`: the report then lists what
changed since (a moved Assay pin, removed declarations, weakened statuses,
changed statements).

## The pointer

`content/submissions/<id>.json`, `assay-web/submission@1`. Exactly these
fields:

| Field | Value |
| --- | --- |
| `schema` | `"assay-web/submission@1"` |
| `id` | The map's id, and the file's name: `[a-z][a-z0-9-]{0,39}` |
| `repository` | `owner/name` of a public GitHub repository made from Assay's template |
| `commit` | A full 40-hex commit id, never a branch or a tag |
| `contact` | The author's GitHub handle, `@name` |

The map with the same id must be a scheme map (`subject: "scheme"`), and if it
joins a snapshot (`derived`), that snapshot is its own: of exactly this
repository at exactly this commit.

## Trust

Everything in a submission is untrusted input, and everything a page shows
from it is escaped.

- **No privileged CI.** Workflows run on `pull_request` only, never
  `pull_request_target`; no secret is read anywhere; the token reads public
  data; nothing is pushed, commented or deployed from a pull request.
- **Public code at fixed commits.** The repository is fetched anonymously,
  so a private one cannot pass; a commit is a full id. Nothing of the
  repository is built or run: its files are read as text.
- **Data only.** Every JSON file under `content/` is read strictly: at most
  256 KiB (2 MiB for a snapshot), no key twice in an object (a reviewer would
  read one value and the site use the other), nesting at most 32 deep, and no
  control, bidirectional-override or invisible character in any key or value,
  escaped or not. Text goes through the escaping markup; a module's title
  from the repository is shown with its links as plain text; diagrams go
  through the declarative renderer; interactive figures and checks are named
  from this site's own registries. A fuzz test runs the markup, the map
  renderer and the reader on hostile text.
- **Review.** `.github/CODEOWNERS` asks a maintainer to review every change
  to `content/`. Only a maintainer adds a review record (`reviewed`), and
  `scripts/check-reviews.mjs` holds it to the text that was reviewed.
- **Status from evidence.** A map's text never states a status; the verdict
  engine gives it, and a missing proof is *No evidence*, never a failure.
