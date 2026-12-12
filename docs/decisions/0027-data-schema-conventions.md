# 0027 — Data schema conventions

Status: accepted · 2026-12-12 · Roadmap: M1.1, M1.2, M1.9, M1.12 · Spec: §4, §5, §15

## Context

Spec §5 defines the shared types and says to write every data-file schema in Zod and generate JSON Schema from it. It leaves open how strict the schemas are, which id spelling counts, what "at least one language set" means for an empty string, and how the generated files stay in step with the code. Every schema of M1.2 builds on these answers, and validation on open (M1.9) acts on them.

## Decision

- **Closed objects.** Data-file schemas use `z.strictObject`: a field the schema doesn't know fails validation, so a typo in a hand-edited file reaches the Repair Center instead of being silently dropped. The JSON Schemas say the same with `additionalProperties: false`, which a test checks for every object. A newer data format comes with a higher `schemaVersion`, which validation on open reads before the rest of the file.
- **Ids** are ULIDs in canonical form: 26 characters of uppercase Crockford base32. Lowercase is refused, so one id has one spelling in folder names and references. Generating ids waits for M1.3, where `Platform` supplies the clock and randomness.
- **Dates.** `ISODate` is a real calendar day (`2026-12-04`) or a month (`2026-12`). `ISODateTime` has seconds (fractions allowed) and needs `Z` or a numeric offset; the app always writes seconds.
- **`I18nText`** holds non-empty text for at least one language from `LANGS`. An empty string is not a translation: clearing it removes the key.
- **`Tag`** is lowercase; spaces are allowed inside it, no other whitespace.
- **`Provenance`** carries `verifiedAt` only when `verified` is true: a union on `verified`, which JSON Schema shows as `oneOf`. A verified item may lack the time (an import that can't know it).
- **`locale`** in the manifest is one of the five presets in spec §15. M1.12 gives them their defaults.
- **JSON Schema files.** `docs/schema/` holds one self-contained JSON Schema (draft 2020-12, `$id` on raw.githubusercontent.com) per data-file kind, made with Zod's `z.toJSONSchema`; shared types appear as `$defs` in each file. A Vitest file snapshot compares the committed files with the generated ones, so CI fails when they drift; `pnpm schema` rewrites them.

## Consequences

- A hand-added field quarantines its file. The Repair Center (M1.15) names the field, so the fix is a small edit.
- Zod refinements, such as "at least one language", don't appear in JSON Schema on their own. Prefer a shape that Zod exports (a union, a literal, a pattern); otherwise add the matching keyword through `.meta()` (`minProperties: 1` for `I18nText`).
- Other tools can validate a data folder file by file with a draft 2020-12 validator that reads patterns as ECMA-262 regexes in Unicode mode (Ajv, for one): `Tag` uses `\p{…}` property escapes.
