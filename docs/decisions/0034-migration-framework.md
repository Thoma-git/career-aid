# 0034 — Migration framework

Status: accepted · 2026-12-18 · Roadmap: M1.7, M1.9, M1.13, M1.14 · Spec: §4, §17 M1 · Builds on: [0031](0031-repository-layer.md), [0032](0032-zip-backups-and-restore.md), [0033](0033-version-history.md)

## Context

Spec §4 "Validation on open" step 2 says: if `schemaVersion` is older than the app's, make a backup and then run the migrations in order; if it is newer, open read-only and ask the user to update the app. §17 M1 asks for the framework with a sample v1 → v2 migration and a pre-migration backup. The spec is silent on what a migration is, how one survives a crash, where the sample lives, which backup comes first, what the newer case returns, and how a manifest that no longer fits today's schema is read. The owner chose all six recommendations in the M1.7 question round on 2026-12-18.

## Decision

- **A migration is pure functions per file kind.** `Migration` (`packages/core/src/migration/`) has `to` (the version it produces), a `description`, an optional `manifest` transform and optional `files` transforms keyed by data-file kind (`unknown → unknown`; JSON Lines line by line). Files are found with the repository's path templates. A changed YAML file is written with `updateYaml`, so comments and key order survive; a file whose data didn't change keeps its text byte for byte. A file that doesn't parse (or isn't UTF-8) is left alone and listed under `unreadable`, for validation on open (M1.9) to quarantine. Moving or renaming files isn't supported until a migration needs it.
- **Crash safety by idempotence.** Each step writes its files first and the manifest last, with `schemaVersion` raised to `to`. Every transform must be total and give the same result when run twice (`f(f(x))` equals `f(x)`), checked with fast-check. An app stopped halfway runs that step again on the next open. No staged copy of the folder.
- **The sample is test-only.** `MIGRATIONS` is empty and `SCHEMA_VERSION` stays 1; `migration/testing/sample-v2.ts` holds the sample (a job's `location` text becomes `{ place }`, a usage line's `local` flag becomes `runsOn`). A test checks that `MIGRATIONS` has exactly one migration for every version up to `SCHEMA_VERSION`; a gap or a duplicate fails with `missing-migration` before any backup is made.
- **Backup first.** `migrateFolder(folder, { history, backups })` calls `history.open()`; with history on, the backup is `history.backupBefore('before-migration')`, otherwise (off or unavailable) a `before-migration` zip. If the backup fails (a read-only folder, a full disk), nothing is migrated and its error is thrown. With history on, `history.afterMigration(from, to)` commits the result as "Migrated data folder from version 1 to 2".
- **A newer folder is left alone.** The result is `{ outcome: 'newer', reason }` with a `NewerSchemaReason` (`kind: 'newer-schema'`, `found`, `supported`), and nothing is written. `ReadOnlyReason` is now the union of `LockHeldReason` (the lock's two kinds) and `NewerSchemaReason`, and `readOnlyFolder(folder)` gives the folder with every write failing `read-only`. M1.9 releases the lock and opens it that way; M1.14 shows "update the app".
- **An older manifest is read loosely.** `readManifestHead` checks only `app` and `schemaVersion` (a whole number, at least 1) and keeps the rest unchecked; a missing, non-UTF-8, unparsable or non-matching manifest fails `migrateFolder` with `invalid-manifest`. History's `status()` reads `versionHistory` the same way, so a folder that still needs a migration can make its pre-migration commit.

## Consequences

- Nothing in the app calls `migrateFolder` yet. M1.9 runs it as step 2 of validation on open, before structure and file checks; M1.13 adds the older/newer `schemaVersion` fixtures; M1.14 shows the read-only banner for a newer folder and the copy (decision 0024).
- The first real format change adds its migration to `MIGRATIONS`, raises `SCHEMA_VERSION`, and keeps tests from every older version (spec §16). From v0.6.0 that is a DoD item.
- Transforms work on raw data and can't lean on today's schemas, which describe only the newest version. A transform must handle any value, returning what it doesn't recognise unchanged.
- A migration stopped halfway leaves a folder with some files in the new shape and the old version number. The next open finishes it; the backup made before holds the old state.
