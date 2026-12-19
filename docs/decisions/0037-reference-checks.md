# 0037 — Reference checks

Status: accepted · 2026-12-19 · Roadmap: M1.9b, M1.15a, M1.15 · Spec: §4 "Validation on open" step 5, §9 "Submission snapshot" · Amends: [0036](0036-validation-on-open.md) (where the hash lives), [0029](0029-platform-and-file-io.md) (DataFolder members) · Builds on: [0029](0029-platform-and-file-io.md), [0035](0035-in-memory-index.md)

## Context

Spec §4 step 5 asks for the dangling references in a data folder, each listed with a suggested fix: an application whose job is missing, a variant pointing to a deleted profile item, and a snapshot with missing files or a changed hash. The roadmap adds a file whose `id` differs from its folder. Decision 0036 placed the step after the index, since it needs the parsed values, and named a `Platform.sha256` for the snapshot hashes. The spec doesn't say what a suggested fix is, who applies it, or which other references count. The owner chose all five recommendations in the M1.9b question round on 2026-12-19.

## Decision

- **Find now, fix later.** `checkReferences(index, folder)` (`packages/core/src/validation/references.ts`) finds the issues and attaches a suggested fix to each, as data. It writes nothing, so it runs the same on a read-only folder. Applying a fix is a new step, M1.15a, in core, before the Repair Center (M1.15) shows the issues.
- **In the open result.** `openDataFolder` returns the issues in `references`, next to `issues` (the file issues of step 4), sorted by path; the issues of one file keep the order they were found in.
- **Four cases, one fix each.** `path` is always the file that holds the reference.
  - `missing-job`: an application whose `jobId` names no job in the index. Fix: `restore-file` for `jobs/<id>/job.yaml`, from a backup or the version history. The application isn't changed. A job whose file was quarantined in the same open counts as missing. A job filed under another folder name but carrying that id is not missing: its `id-mismatch` fix is the one suggested.
  - `missing-profile-item`: a CV variant whose `headlineId`, `summaryId`, section item, `bulletIds` entry or override bullet names nothing in the master profile. The reference (`ref`) says which field, section and item (counted from 0). A missing item is reported once, not again for its bullets. Fix: `remove-reference`. Every array in the profile holds items with an `id`, so an item id is any of them; bullets belong to their item. While the profile itself is missing or quarantined, these checks are skipped: the profile's own issue says enough.
  - `snapshot-file-missing` and `snapshot-file-changed`: a file recorded in a submission, at `applications/<id>/snapshots/<submission-id>/<path>`, is gone (a folder, a link or a named pipe in its place counts as gone, also a link that leaves the folder) or has another SHA-256. At most eight files are hashed at once, so a folder with many submissions doesn't run out of file handles. The issue names the application and keeps the recorded hash, which is never rewritten: it is the evidence of what was sent (spec §9). Fix: `restore-file` for the snapshot file.
  - `id-mismatch`: a theme, CV variant, letter, company, job, application or document whose `id` differs from its folder or file name. Fix: `set-id` to that name, because the index and every reference use the name. Run logs are left out: the index keeps only their run id, not the date in their file name.
- **Only these four.** Other references (a variant's `themeId`, `forJobId` and `derivedFrom`; an application's `cvVariantId`, `letterIds` and contacts; a letter's `jobId`) wait for the step that needs them.
- **The hash lives on `DataFolder`.** `folder.sha256(path)` returns lowercase hex and fails like `readBytes`, and with `not-a-file` for anything but a plain file: a link may stand for a file it doesn't own, and opening a named pipe blocks. NodePlatform reads the file in chunks, so a large PDF needn't fit in memory; InMemoryPlatform uses Web Crypto. Being on the folder, it can only reach files inside the data folder. A disk error while hashing is thrown, like any other on open. The watcher (M1.10) can use it the same way.

## Consequences

- M1.15a adds the code that applies each fix, re-reading the file first, since it may have changed since the open. M1.15 shows the issues and offers the fix.
- A restore fix only names the file; whether a backup or a commit holds it is for M1.15a and M1.15 to find out.
- A snapshot file that isn't listed in its submission isn't reported.
