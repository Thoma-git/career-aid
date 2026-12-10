# 0026 — YAML: read with js-yaml, write with yaml

Status: accepted · 2026-12-10 · Roadmap: M0.17 (spike S6), M1.2, M1.5, M1.9 · Amends: [0005](0005-files-and-in-memory-index.md) · Evidence: [milestones.md → S6](../milestones.md#s6--data-scale-and-ci-m017)

## Context

Decision 0005 handles all YAML with the `yaml` package, because its Document API keeps comments and key order when the app edits a file the user also edits by hand. Spike S6 opened a fictional folder with 500 jobs in Electron's main process:

- With `yaml`, parsing took about 60 % of the open time: ~970 ms in total on all cores and ~1.4 s on one core. At 1,500 jobs it took ~2.5 s, over the 2 s target (decision 0012).
- js-yaml 5's `load` parsed the same 1,151 documents 6–8× faster (~490 ms total, ~1.1 s at 1,500 jobs) and returned identical data. Like `yaml`, it uses the YAML 1.2 core schema, keeps dates as strings and rejects duplicate keys.

## Decision

- **Reading** data files (validation on open, the watcher's revalidation, the Repair Center) uses js-yaml (MIT) `load` with `schema: CORE_SCHEMA` passed explicitly.
- **Writing** uses `yaml`'s Document API, unchanged from decision 0005. To edit a file, the repository layer parses that one file with `parseDocument`, applies the change and serialises it, so comments and key order survive.
- Both libraries live behind one small YAML module in `packages/core`; no other code imports either library directly.
- The YAML round-trip property tests (M1.2) parse each generated document with both libraries and assert equal results, and also check that the data survives writing with `yaml` and reading with js-yaml.

## Consequences

- Opening stays in the main process with headroom up to about 1,500 jobs. Moving parsing to the utility process remains the fallback beyond that (decision 0005).
- Two YAML parsers can disagree on edge cases. The core schema on both sides and the cross-parse property tests are the guard; a mismatch found later is a bug in the YAML module, not in the schemas.
- One more runtime dependency, on the licence allowlist (decision 0007).
- Skill frontmatter (decision 0003) is tiny and stays on `yaml`.
