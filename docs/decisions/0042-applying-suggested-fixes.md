# 0042 — Applying suggested fixes

Status: accepted · 2026-12-19 · Roadmap: M1.15a, M1.15 · Spec: §4 "Validation on open" step 5, §9 "Submission snapshot" · Builds on: [0030](0030-data-folder-lock.md), [0032](0032-zip-backups-and-restore.md), [0033](0033-version-history.md), [0037](0037-reference-checks.md)

## Context

Decision 0037 made the reference checks report a suggested fix with each issue, as data, and left applying them to M1.15a: `restore-file` from a backup or the version history, `remove-reference` from a CV variant, and `set-id` to the folder or file name. Each fix must re-read the file first, since it may have changed since the check, and write under the lock. The spec doesn't say which backup a restore uses, what happens when the issue has changed in the meantime, or how the index learns about the change.

## Decision

- **One entry point.** `applyFix(deps, issue, { source? })` (`packages/core/src/validation/fixes.ts`) answers `applied` (with the path written), `stale` or `no-source`. `deps` holds a `WriteLock`, so a read-only folder can't apply a fix. Its type rules that out, with no check needed when the app runs.
- **Re-read, then `stale`.** Every fix first reads what it changes and checks that the issue still holds as it was found: the application still names that job and the job file is still missing; the snapshot file is still recorded with that hash and is still missing or different; the variant still holds that id at that place (section and item index), and the profile still lacks it; the file's `id` is still the one found. If anything differs, or the file no longer reads, nothing is written and the answer is `stale`: the caller checks again. Two issues in one variant can shift each other's positions, so the second may come back `stale` after the first is fixed.
- **Restore sources.** `restoreSources(deps, issue)` lists the backups in `.backups/`, and the commits while the version history is on, that hold the file, newest first. A source is checked by reading the one file (`Backups.readFile`, which inflates only that entry; `History.readAt`), never by restoring. For a snapshot file a source counts only if its copy has the recorded SHA-256: anything else isn't what was sent (spec §9). `applyFix` uses the source it is given, checked the same way, or else the newest; none → `no-source`.
- **Restores go through backups and history.** A restore calls `Backups.restoreFile` or `History.restoreFile`, so the current state is saved first (a `before-restore` zip or commit) and nothing is lost, also when a changed snapshot file is replaced.
- **The other fixes are ordinary saves.** `remove-reference` and `set-id` write through the repository (YAML merged, so the user's comments stay) and note the save for the next history commit. Removing a variant's last chosen bullet leaves `bulletIds: []`; leaving the list out would mean all of the item's bullets. An override left with no bullets and no text is dropped.
- **The index isn't touched here.** Fixes write through the repository they are given. Once M1.16 starts the watcher, passing its repository keeps the index in step; a restore, written by the backups or history, reaches the index as a change the watcher reads. Until then the caller opens the folder again.

## Consequences

- M1.15 shows each issue with its fix, can offer the list of restore sources, and checks again after each fix, so a `stale` answer turns into the current issue.
- A fix doesn't check that a restored job file is valid; validation reports it if not.
