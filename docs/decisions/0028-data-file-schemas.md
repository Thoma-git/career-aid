# 0028 — Data-file schemas: refinements of spec §5

Status: accepted · 2026-12-13 · Roadmap: M1.2, M1.5, M1.9, M6 · Spec: §4, §5, §7, §14 · Amends: spec §5 · Builds on: [0026](0026-yaml-read-and-write-libraries.md), [0027](0027-data-schema-conventions.md)

## Context

Spec §5 gives the data model as TypeScript sketches and allows field names to be refined as long as every concept stays. Writing them as closed Zod schemas (decision 0027) raised questions the sketches leave open: how `& Provenance` combines with a closed object, where the format version lives, what a schedule looks like, how strict URLs and emails are, and the shape of the files §5 names without sketching (saved searches, watchlist, run log, usage line). Validation on open (M1.9), the repository layer (M1.5) and the scheduler (M6) all build on the answers. The owner chose items 1, 3 and 4 in the M1.2 question round on 2026-12-13.

## Decision

1. **One format version, in the manifest.** Only `career-aid.json` carries `schemaVersion`; `profile.yaml` loses the field §5 gave it. The number versions the whole folder, and migrations (M1.7) move all files together, so no two numbers can disagree.
2. **Provenance is a nested field.** Items that §5 writes as `extends Provenance` or `& Provenance` carry `provenance: { source, verified, verifiedAt? }`. A union on `verified` (decision 0027) can't be merged into a closed object without repeating every item twice in the JSON Schema; a nested field keeps one `Provenance` definition and the check stays `item.provenance.verified`.
3. **Schedules are cron strings.** `{ cron: "30 7 * * 1-5", timeZone: "Europe/Zurich" }`: five cron fields (spaces or tabs between them) and an IANA time zone name, as croner reads them (decision 0002). The schema checks only the form; M6 checks the expression with croner. The UI shows it in words ("weekdays at 07:30").
4. **URLs are http(s); emails are loose.** Every URL field is an absolute `http://` or `https://` address with no whitespace, stored exactly as written, so a `javascript:` or `file:` link can never reach a rendered CV or a link the app opens. An email needs one `@` with text on both sides, so a hand-typed address isn't quarantined for a quirk.
5. **No records in data files.** A map keyed by ids or names becomes a list of objects (`override.bullets: [{ bulletId, text }]` in a CV variant), and `criteria.weights` is an object with all seven soft dimensions required. Every object stays closed, which the JSON Schema test checks.
6. **Small refinements.** `Text` (at least one non-space character) for names and labels; `RelativePath` (forward slashes, no `.` or `..` segment, no backslash, colon or control character) for every stored path; `Sha256` as lowercase hex; currencies as ISO 4217 codes; pay periods `year`, `month` or `hour` everywhere; paired bounds must be in order (workload `minPercent ≤ maxPercent ≤ strongFitMaxPercent`, a stated salary's `min ≤ max`, an estimate's `low ≤ median ≤ high`), which only Zod checks because JSON Schema can't compare fields; `Job.notes` holds intake notes (spec §7, channel C); a `form-answer` letter, and only that type, has `form: { question, charLimit? }` (decision 0015); `DismissReason` values are kebab-case (`commute-location`, `tech-stack`, `domain`, `applied-elsewhere`).
7. **Files §5 names without a sketch.**
   - `searches/saved.yaml`: `{ searches: [{ id, name, prompt, useCriteria, schedule?, enabled, resultsWanted, freshnessDays, includeNearMisses }] }`.
   - `searches/watchlist.yaml`: `{ schedule, enabled, companies: [{ id, name, companyId?, url, source? }] }`; `source` is an ATS feed (`kind: ats`, its name and URL), `json-ld` or `page-text`, absent until the first check (decision 0009).
   - `searches/watchlist-state.json`: `{ companies: [{ entryId, lastCheckedAt, pageTextHash? }] }`, app-written.
   - `searches/runs/…yaml`: `{ id, kind, savedSearchId?, startedAt, finishedAt?, result, stopReason?, queries, candidatesFound, recommended: [{ jobId, reason }], nearMisses, rejected }`; a near-miss or rejection names title, company and reason, and a job id only if it became a job. `stopReason` is required when `result` is `stopped` or `failed`, and absent when it is `completed`.
   - `usage/<yyyy-mm>.jsonl`: one `{ at, provider, model, skill, tier?, local, inputTokens, outputTokens, builtInSearches, estimatedCost, currency, jobId?, applicationId?, runId? }` per line: ids, counts and cost, never prompt text.
   - `applications/contacts.yaml`: `{ contacts: Contact[] }`.
8. **One registry.** `DATA_FILES` in `packages/core/src/schema/files.ts` lists every file kind with its path and schema; `formatOf` reads the format (`yaml`, `json`, `jsonl`) from the extension. The JSON Schemas in `docs/schema/` are generated from it, one per kind, and validation on open (M1.9) will read it too.

## Consequences

- The generated JSON Schemas in `docs/schema/` are the exact contract; spec §5 stays the readable overview and points to them.
- A profile written by hand with `schemaVersion` fails validation as an unknown field. No real data exists yet (v0.2.0), so nothing needs migrating.
- Property tests derive values from the Zod schemas (`schema/testing/arbitrary.ts`) and check, for every kind, that unknown fields are refused and that YAML written with `yaml` reads back identically with js-yaml and with `yaml` (decision 0026). A new schema type the deriver doesn't know fails those tests until it is added.
- js-yaml 5 brings `argparse` (PSF-2.0), which only its command-line tool imports; it has a reviewed licence exception and stays out of the app bundle.
