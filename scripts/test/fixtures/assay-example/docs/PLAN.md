# Plan

## Target

| Item | Value |
|------|-------|
| Reference repository | |
| Tag and commit | |
| Specification | |
| Known-answer tests | |

## The scheme contract

A scheme joins Assay when this repository has (Assay `docs/DEVELOPMENT.md` § 4.5):

| # | Item | Status |
|---|------|--------|
| 1 | A pinned target (above) | |
| 2 | The pinned chain: Assay at a commit, `lean-toolchain` equal to Assay's | done |
| 3 | Parameter sets as data, sizes proved equal to the specification's tables | |
| 4 | Executable key generation, signing and verification on byte arrays | |
| 5 | All official known-answer tests reproduced through `Assay.Kat.Runner` | |
| 6 | Specification quirks recorded (`docs/DEVELOPMENT.md`) | |
| 7 | Bridge theorems, or each executable function listed as tested only | |
| 8 | Correctness: honest signatures verify, for every parameter set | |
| 9 | Security: the scheme's notion as a bound on a named reduction under named assumptions | |
| 10 | The shared gates in CI (`assay-gates.yml`) | done |
| 11 | Differential tests against the reference (`Assay.Kat.Differential`, the `differential-command` of the gates) | |

## Milestones

One pull request per milestone, each with every test passing locally.
