# Domain docs

How the engineering skills should read this repo's domain documentation. Single-context layout, but with this project's own file names.

## Before exploring, read these

- **Glossary:** the `### Glossary` table in [`docs/spec.md`](../spec.md) §1. There is no `GLOSSARY.md` and none should be created.
- **Decisions (ADRs):** [`docs/decisions/`](../decisions/), files named `NNNN-title.md` (e.g. `0012-roadmap-and-delivery-process.md`). Read those that touch the area you're about to work in. Later decisions can amend earlier ones; a note's `Amends:` line says which.
- **Spec:** the sections of `docs/spec.md` that the roadmap step names (§n).

## Writing to them

- **New or sharpened term:** add or edit a row in the spec §1 glossary table, in the same change that introduces the term. Keep the two-column format (`Term | Meaning`).
- **New decision:** write `docs/decisions/NNNN-title.md` with the next free number, in the format of the existing notes: a `Status: … · YYYY-MM-DD` line, then `## Context`, `## Decision`, `## Consequences`. If it changes the spec, edit the spec too and name the sections in an `Amends:` line.
- Doc and spec changes are shown to the owner before they are committed.

## Use the glossary's vocabulary

When your output names a domain concept (a step title, a refactor proposal, a hypothesis, a test name), use the term as the glossary defines it. Don't drift to synonyms.

If the concept you need isn't in the glossary, either you're inventing language the project doesn't use (reconsider) or there's a real gap (add the term, as above).

## Flag decision conflicts

If your output contradicts a decision note or a MUST in the spec, say so explicitly rather than silently overriding it:

> _Contradicts decision 0005 (files and in-memory index), but worth reopening because…_

The spec's rule applies: never weaken a MUST to make a step pass; raise it with the owner.
