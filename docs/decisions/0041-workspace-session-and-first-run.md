# 0041 — Workspace session and first run

Status: accepted · 2026-12-19 · Roadmap: M1.14a, M1.14b, M1.16 · Spec: §4 "First run", §4 "Writing safely" · Amends: [0036](0036-validation-on-open.md) (open options), [0038](0038-watcher.md) (who starts the watcher) · Builds on: [0030](0030-data-folder-lock.md), [0031](0031-repository-layer.md), [0032](0032-zip-backups-and-restore.md), [0033](0033-version-history.md), [0039](0039-app-config-and-sync-folders.md), [0040](0040-locale-presets.md)

## Context

Spec §4 "First run" lists the welcome screen's three choices (create, open, try the example data) and what each does. Decisions 0030 to 0040 each left part of opening a folder to M1.14: take the lock and offer **Take over**, show the refusals and the git-remote warning, make the daily backup or open the version history, show the "update the app" banner and the open's findings, start the watcher, remember the folder, and write the chosen locale. That is more than one M step. The spec doesn't say where the open folder lives, who shows the folder picker, how the demo copy is made and thrown away, what a new manifest holds before onboarding, or what happens at start once a folder is known. The owner chose all seven recommendations in the M1.14 question round on 2026-12-19.

## Decision

- **Two steps.** M1.14a builds the workspace session in core and its IPC procedures. M1.14b builds the welcome screen, the banners and the E2E flows. Starting the watcher moves to M1.16, which already reopens folders.
- **One session in the main process.** `createWorkspaceSession(deps)` (`packages/core/src/workspace/session.ts`) holds at most one open data folder: the `openDataFolder` result, its lock and whether it is the demo. Its operations run one at a time. Its results are Zod schemas (`SessionState`, `ActionResult` in `workspace/state.ts`), which the IPC procedures use as their output schemas. `state()` gives what the renderer shows: nothing open (with why the last folder didn't open at start, if it didn't), or the open folder's name, path, demo flag, read-only reason and issue counts. Core reaches the outside only through `Platform` and the session's own `deps`.
- **The folder picker runs in the main process.** The `workspace.create` and `workspace.open` procedures show the OS dialog themselves (`deps.pickFolder`) and return the outcome. The renderer never sends a path, so no IPC input can name a folder. A cancelled dialog returns `cancelled`.
- **Create.** `createDataFolder` with these manifest fields and no further questions (the wireframe has only "Choose folder…"):
  - `profileName`: the computer's user name (the profile editor, M2, changes it);
  - `locale`: from the UI language, German → `de-CH`, English → `en-international`, the two finished presets (decision 0040);
  - `defaultDocumentLanguage`: that preset's document language;
  - `defaultThemeId`: `DEFAULT_THEME_ID`, a fixed id kept for the built-in default theme M3 ships (the Jane Doe manifest uses it too);
  - version history off (the field left out).
  The new folder's write lock goes straight into the open (`OpenOptions.lock`), so no other process can slip in between creating and opening.
- **Open.** `openDataFolder` on the picked folder. Every outcome comes back to the renderer: `not-a-data-folder`; `manifest-missing` and `manifest-invalid`, which remember the folder so `workspace.recreateManifest` can write a new manifest (fields as for create) and open it again (`in-use` if another process locked the folder meanwhile: nothing to take over, M1.14b); `locked-needs-migration`, which keeps the read-only lock so `workspace.takeOver` can take it; and `opened`, read-only or not, with the counts of file issues, references and conflict copies. The renderer goes to the Repair Center when there are issues, otherwise Home (M1.14b).
- **Take over.** For an open read-only folder whose lock another process holds, or a `locked-needs-migration` result, `workspace.takeOver` calls the lock's `takeOver()`. With the write lock it gets, the folder is opened again in full through `OpenOptions.lock`: releasing the lock and opening again would find the other process still alive and open read-only once more. A lock that changed since it was shown stays read-only, with the new reason.
- **After an open** (not the demo): the folder is recorded in the app config (`recordOpen`) with the manifest's `profileName`; if writable, with version history on `history.open()`, otherwise `backups.ensureDaily()`. These run after the open has returned, since the daily zip covers the whole folder; closing waits for them before it releases the lock. A failure is logged by class and code (`errorTag`, now in core) and doesn't undo the open.
- **The demo.** `deps.demo.create()` copies `examples/jane-doe` into a new temporary folder (Node: `mkdtemp` in the OS temp folder, prefix `career-aid-demo-`), which is opened like any other. Packaged builds ship the example as an extra resource. The copy is never recorded in the app config and gets no backup and no history. `deps.demo.discard(root)` deletes it on close and on quit. Only a folder `demo.create()` made is ever deleted; this is the app's own temporary copy, not user data.
- **Close.** `close()` saves pending history (`flush`), releases the lock and discards a demo copy. The main process calls it on quit, so the lock no longer waits for M1.16; `workspace.close` is for "Create your own workspace" on the demo banner and, later, the switcher.
- **At start**, the last opened folder (`lastOpened()`) is opened again. If that gives anything but `opened`, or throws, the session stays empty and `state()` says why (`lastFolder: { name, path, outcome }`), so the welcome screen can show a line about it. A start without a known folder shows the welcome screen.
- **Logging.** A cleared stale lock is logged with why, pid, host and start time (decision 0030). Opens log the outcome and counts. Never a path or folder content.

## Consequences

- `OpenOptions` gains `lock`: a write lock the caller already holds on that folder. `openDataFolder` uses it instead of taking one and releases it on any outcome but `opened`, as before.
- The demo copy lives in the OS temp folder. After a crash it stays there until the OS clears it; nothing else reads it.
- The renderer can't open an arbitrary path. When M1.16's switcher opens a known folder, its procedure takes an entry of the app config's list, never a free path.
- Until M1.16 the watcher doesn't run: an outside edit is seen at the next open.
- The sync note stays with M1.16 (decision 0039).
