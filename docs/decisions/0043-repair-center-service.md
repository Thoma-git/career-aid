# 0043 — Repair Center service

Status: accepted · 2026-12-23 · Roadmap: M1.15b, M1.15c · Spec: §4 "Validation on open", §4 "Sync clients" · Builds on: [0036](0036-validation-on-open.md), [0037](0037-reference-checks.md), [0039](0039-app-config-and-sync-folders.md), [0041](0041-workspace-session-and-first-run.md), [0042](0042-applying-suggested-fixes.md)

## Context

Spec §4 says the Repair Center lists each issue an open found, with what is wrong, the affected file, and actions: open the file in the system editor, restore from backup, revalidate, accept the suggested fix, and discard after explicit confirmation. The rest of the app stays usable. Decisions 0036 to 0042 built the findings: file issues (quarantined or left in place), reference issues with suggested fixes and a way to apply them, and conflict copies. The workspace session (0041) reported only their counts. The spec doesn't say how the renderer names an issue, how "revalidate" works, what "discard" removes, how a quarantined file comes back, or where the system editor is opened from. M1.15 was bigger than one M step. The owner chose all seven recommendations in the M1.15 question round on 2026-12-23.

## Decision

- **Two steps.** M1.15b builds the service in core and its IPC procedures. M1.15c builds the page, the sidebar entry and the E2E flow.
- **The session keeps the findings.** The open folder's session entry holds what the open found (`Findings`: files, references, conflict copies) and the ids the person discarded. `repair.list()` gives the issues that weren't discarded as `RepairIssue`s (`workspace/state.ts`), in the order files, references, conflict copies. Each issue has an id, its file and the actions it allows. Field paths and codes are sent, never Zod's English messages or file content. The session's issue counts are the visible ones.
- **Issues are named by id, never by path.** The id is built from what was found: kind, file, and what tells it apart in that file (`issueId` in `workspace/repair.ts`). The same issue found again keeps its id. Every `repair.*` procedure takes an id; an unknown id answers `not-found`, and an action the issue doesn't offer answers `not-allowed`. Each answer carries the new list.
- **Actions per issue** (`actionsFor`):
  - invalid file: revalidate, restore, open, show, discard;
  - missing job: apply fix, restore, open, show, revalidate, discard;
  - missing profile item, id mismatch: apply fix, open, show, revalidate, discard;
  - snapshot file missing or changed: restore, show, revalidate, discard;
  - conflict copy: open, show, revalidate, discard.

  A read-only folder allows only open, show and revalidate.
- **Checking again = opening again under the held lock.** "Revalidate all", and every fix, restore or put-back that wrote or found the issue `stale`, runs `openDataFolder` again with the lock the session holds (`OpenOptions.lock`), so the index and the issues match the files. Pending history saves are committed first, since the open makes a new history. A read-only folder is opened without a lock, so if its lock has come free it becomes writable. If the folder no longer opens (its manifest removed, say), it is closed and `state()` says why, as at start; the answer is `closed`. The watcher (M1.16) may later make part of this unnecessary.
- **Quarantined files stay listed until resolved.** A new check no longer sees a file the quarantine moved, so the session keeps the earlier invalid-file issues of quarantined files until anything is at their path again or the new check found that path broken itself (`carryQuarantined`). Starting the app again doesn't bring them back; they stay in `.quarantine/`.
- **Revalidating a quarantined file puts it back** (`putBack`). The copy is migrated from the `schemaVersion` its run's `reason.json` recorded (`migrateText`, the migrations' transforms for one file), checked as an open would (`decode`), and written to its own path with an atomic write. The copy stays in the quarantine. A copy that still fails updates the issue with the new failure (`still-invalid`). A folder or link at the path answers `blocked`. Revalidating any other issue checks the folder again.
- **Restore.** A reference issue's restore is `applyFix` with the chosen source (decision 0042). An invalid file restores its path with `restorePath`: the newest backup or commit holding it, or the one chosen from `pathRestoreSources`, through `Backups/History.restoreFile`, which save the current state first. It is offered when the path is free or holds the broken file; a folder or link there answers `blocked`.
- **Discard deletes nothing.** The procedure takes `confirmed: true`, so the renderer must have asked. A conflict copy is moved to the quarantine (`quarantineOne`), so it stops coming back at every open. Any other issue is hidden while the folder stays open: a quarantined file stays in `.quarantine/`, and a reference issue comes back at the next open.
- **Open and show run in the main process.** The session finds the file: a quarantined file's copy, a conflict copy, or the file holding the reference; for "show", the nearest folder that exists. It passes that to `deps.reveal(root, path, how)`. The app resolves it (`platform/reveal.ts`) and refuses anything outside the data folder after following links. "Open" is allowed only for `.yaml`, `.json`, `.jsonl` and `.md`, so a folder's content can never make the app start a program. Then it calls Electron's `shell.openPath` or `shell.showItemInFolder`.
- **Out of scope:** keeping the other side of a conflict copy (merging its content), and accepting a changed snapshot file as the new one. Both can come later as steps of their own.

## Consequences

- M1.15c renders `repair.list()` and the actions each issue offers, and asks before `discard`. It refreshes `workspace.state` after each action, since the counts and a `closed` folder show there.
- Every fix checks the whole folder again. Spike S6 measured about 1 s to open a folder with 500 jobs, which is acceptable for an action the person starts. If it becomes slow, the watcher's per-file updates (M1.16) can replace it.
- Hidden issues are kept in memory only.
- A quarantined file put back is noted as `created` for the next history commit.
