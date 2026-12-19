# 0035 — The in-memory index

Status: accepted · 2026-12-18 · Roadmap: M1.8, M1.9, M1.10 · Spec: §2 "Storage", §4 step 6, §7, §12 · Builds on: [0005](0005-files-and-in-memory-index.md), [0031](0031-repository-layer.md) · Amended by: [0038](0038-watcher.md) (paths)

## Context

Decision 0005 builds typed maps and a MiniSearch full-text index from the data files on every open, and never stores them. Spike S6 measured MiniSearch 7.2 over 500 postings at about 110 ms, with the whole open at about 0.5 s (js-yaml). M1.8 asks for the index with a scale test of 500 jobs in under 2 s. The spec doesn't say what is searchable, how files that fail validation are handled before M1.9 exists, how the index learns about a single change, or how search matches German text. The owner chose all five recommendations in the M1.8 question round on 2026-12-18.

## Decision

- **One index, every searchable kind.** `createDataIndex()` (`packages/core/src/data-index/`) holds one MiniSearch index with three fields, `title` (boost 3), `company` (boost 2) and `text`, and maps per kind. Searchable kinds and the fields they use:
  - jobs: title, company, and as text the location, summary, responsibilities, requirements, nice-to-have, notes and the posting text from `posting/text.md`
  - applications: their job's title and company, and as text their notes, round names and reminder texts
  - companies: name and aliases
  - contacts: name, organisation and role
  - letters: subject, recipient organisation and name
  - CV variants: name. Documents: title.

  A hit is `{ kind, id, score }`, where `id` keys the matching map. `search(query, { kinds, limit })` serves the Inbox, the tracker's search across jobs, applications, notes and contacts (§12) and the command palette. The maps hold every indexed file kind: profile, criteria, themes, CV variants, letters, companies, jobs, evaluations (by job id), applications, contacts (by contact id), documents, saved searches, the watchlist and run logs (by run id). The manifest (read by validation on open), usage log (read by the cost log) and watchlist state (read by the watchlist check) stay out.
- **Keyed by the file, not the value.** A map key is the id in the file's path (`jobs/<job-id>/job.yaml`). A file whose `id` field differs from its folder is still indexed by its folder name; the reference checks of M1.9 report the mismatch.
- **Load skips what fails and says so.** `loadIndex(repository)` lists and reads every indexed kind in parallel, each job's posting text (`postingTextPath`, beside the other path templates) together with its job, and returns `{ index, skipped }`. A file that can't be decoded as data (`RepositoryError`: not UTF-8, a parse error, a schema error) is left out and returned in `skipped`, sorted by path. Any other error, such as a disk error, is thrown. Quarantine and the Repair Center come on top in M1.9. A posting text that isn't UTF-8 is skipped, and its job is still indexed; a folder in its place is ignored, as `list` ignores a folder named like a data file.
- **Incremental changes.** `put({ kind, key, value })` adds or replaces one file's entries, `remove({ kind, key })` drops them, and `setPostingText(jobId, text)` sets or clears a posting text. A job's change also updates its applications' search entries. The order doesn't matter: an application put before its job, or a posting text before its job, is picked up when the job arrives. Posting texts mirror their files: removing a job keeps its text, and the watcher clears it when `text.md` itself goes. Writes (M1.10 onwards) and the watcher call these instead of rebuilding.
- **Matching for German and English.** Terms are lowercased, "ß" becomes "ss" and accents are dropped (`normalizeTerm`: "Zürich" = "zurich"), for the index and the query alike. Search matches prefixes ("dat" finds "data") and allows small typos (fuzzy 0.2), and every query term must match (`AND`), so adding a word narrows the list.
- **Scale test in both platforms.** `writeScaleFolder` (`@career-aid/core/testing`) writes a fictional folder at S6's size: 500 jobs with about 500 words of posting text, an evaluation for 90 %, 120 companies, 80 applications and 60 run logs. Core checks `loadIndex` on `InMemoryPlatform`; the desktop main tests check it on `NodePlatform` in a temp folder. Both assert under 2 s with `expectWithinBudget`. `pnpm coverage` instruments the code and runs every test in parallel, which roughly doubles the time, so `vitest.config.ts` provides `timeBudgets: false` there: the time is recorded as a test annotation but not asserted. Linux CI runs coverage, macOS and Windows run `pnpm test`, so the budget is still checked in CI.

## Consequences

- `@career-aid/core` depends on minisearch 7.2.0 (MIT, no install script, no dependencies).
- Nothing in the app calls the index yet. M1.9 runs `loadIndex` as step 6 of validation on open and quarantines `skipped`; M1.10's watcher calls `put` and `remove`; M4 builds the Inbox list and its search on top.
- Measured on the owner's laptop: 0.8 s on `InMemoryPlatform` and 0.4 s on `NodePlatform` (warm page cache) for the 500-job folder.
- Dedup (§7, "every job ever shown stays in the index") uses `jobs` and the job fingerprints in M4; it needs no separate store.
- A letter's body and a document's notes are not searched. If the command palette needs them, they go into `text`.
