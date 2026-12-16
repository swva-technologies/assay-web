# Feedback report: example/assay-example at 0000000

Library `Example` on Assay at `c717797`.
This report lists what the repository proves and under which assumptions, what it tests, and what is missing. It does not say whether the scheme is secure: no problem is assumed hard, and a missing proof is reported as missing, not as a failure.

## To fix

Nothing: the pins agree, every listed declaration exists, and no gate or recomputed check fails.

## The scheme contract

As docs/PLAN.md states it: 2 of 11 items done (Assay `docs/DEVELOPMENT.md` §4.5; items 1–5, 10 and 11 make a checked reference, items 6–9 a verified one).

| # | Item | Status |
|---|------|--------|
| 1 | A pinned target (above) | open |
| 2 | The pinned chain: Assay at a commit, `lean-toolchain` equal to Assay's | done |
| 3 | Parameter sets as data, sizes proved equal to the specification's tables | open |
| 4 | Executable key generation, signing and verification on byte arrays | open |
| 5 | All official known-answer tests reproduced through `Assay.Kat.Runner` | open |
| 6 | Specification quirks recorded (`docs/DEVELOPMENT.md`) | open |
| 7 | Bridge theorems, or each executable function listed as tested only | open |
| 8 | Correctness: honest signatures verify, for every parameter set | open |
| 9 | Security: the scheme's notion as a bound on a named reduction under named assumptions | open |
| 10 | The shared gates in CI (`assay-gates.yml`) | done |
| 11 | Differential tests against the reference (`Assay.Kat.Differential`, the `differential-command` of the gates) | open |

The target table leaves “Reference repository”, “Tag and commit”, “Specification”, “Known-answer tests” empty.

## Headline declarations

| Declaration | Status (docs/API_SURFACE.md) | Named hypotheses | In the headline freeze |
|---|---|---|---|
| `Example.ParamSet` | Data |  |  |
| `Example.allParamSets` | Data |  |  |

Named hypotheses are the explicit binders of the statement whose names start with `h`, read from the source text; a hypothesis inside a definition is not seen. A security statement reads as security only under its hypotheses.

## Missing evidence

- No proved headline theorem yet.
- No parameter sets yet (`allParamSets` is empty).
- No `differential-command` in the gates workflow, so no differential tests against the reference run (contract item 11).

## Gates at this commit

No run of the gates was found for this commit, so none is reported. A gate is reported only from a completed run.
