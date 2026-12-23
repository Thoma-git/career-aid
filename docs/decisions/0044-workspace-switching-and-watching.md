# 0044 — Switching workspaces and watching the open one

Status: accepted · 2026-12-23 · Roadmap: M1.16a, M1.16b · Spec: §4 "Writing safely", §4 "Sync clients", §15 "Multiple profiles" · Amends: [0039](0039-app-config-and-sync-folders.md) (known-folder fields), [0041](0041-workspace-session-and-first-run.md) (session operations and state) · Builds on: [0013](0013-workspaces-and-search-sources-in-inbox.md), [0038](0038-watcher.md), [0042](0042-applying-suggested-fixes.md), [0043](0043-repair-center-service.md)

## Context

Spec §15 says the sidebar shows the active workspace (the spec's "profile", decision 0013) with a switcher; switching closes the current folder cleanly, releasing the lock, and opens the other one with full validation; the window title and an accent stripe show which workspace is open. Spec §4 says the app watches the open folder and shows a one-time note for a folder inside a sync service. Decisions 0038, 0039 and 0041 left starting the watcher, handling `reopen-needed`, forwarding the watcher's updates, the sync note, and listing, switching and forgetting known folders to M1.16. The spec doesn't say where a workspace's accent colour comes from, what happens when the folder switched to doesn't open, how the watcher's findings reach the Repair Center, or when the one-time note counts as shown. M1.16 was bigger than one M step. The owner chose all seven recommendations in the M1.16 question round on 2026-12-23.

## Decision

- **Two steps.** M1.16a builds the session's part in core and its IPC procedures. M1.16b builds the switcher, the window title, the stripe, the sync note banner, a minimal Settings → Workspaces page and the E2E flow.
- **The accent colour lives in the app config.** `KnownFolder` gains `accent`, one of the eight `workspace.*` colours of the design tokens (`WORKSPACE_ACCENTS`, indigo first). The first `recordOpen` of a folder gives it the colour the fewest known folders use, the earlier one in the palette on a tie; later opens keep it. The field is optional, so an existing config stays valid without a new `schemaVersion`, and an entry without one gets its colour on its next open. No released build reads the app config yet (it came with M1.11, after v0.1.0), so no older app quarantines a config with the new field. Once v0.2.0 is out, a new field or colour needs a new `schemaVersion`. The colour the open showed is the one saved, even if another folder was opened before the save. The demo is always `graphite`. The data folder doesn't hold the colour, so the same folder can have another colour on a second computer. Choosing one by hand is Settings' work later.
- **Known folders.** `workspace.known` lists the app config's folders, newest first, each with its name, path, last-opened time, accent and whether it is the one open.
- **Switching names an entry of the list.** `workspace.switchTo({ path })` opens a folder only if `path` equals a known folder's path exactly; otherwise it answers `not-known`. The folder already open answers `opened` unchanged. As with Open (decision 0041), the current folder stays open until the next one has opened, and only then closes (history saved, watcher stopped, lock released). A folder that doesn't open answers with its outcome (`not-a-data-folder`, `manifest-missing`, `locked-needs-migration` …), and the person stays where they were. The spec's "close, then open" order is reversed for this: the lock is still released on every switch that succeeds.
- **Forgetting.** `workspace.forget({ path })` removes a known folder from the list and never touches its files. The open folder can't be forgotten (`is-open`), so the open folder is always listed; an unknown path answers `not-known`.
- **The watcher runs while a folder is open.** It starts after every open that read the folder (writable or read-only, not a newer folder) and is closed before the lock is released or the folder is checked again. A watcher that fails to start is logged by code; the folder stays open without it. Fixes write through the watcher's `repository` (decision 0042), so their writes don't come back as outside edits.
- **Its updates go into the findings** the Repair Center lists (decision 0043):
  - `issue`: the file's earlier file issues are replaced by the new one, which stays in place (`quarantinedTo: null`); the file has left the index;
  - `updated`: the file issues at that path go;
  - `removed`: the file issues at that path that weren't quarantined go;
  - `conflict-copy` and `conflict-copy-removed`: the copy is added or dropped;
  - `error`: logged by code only.

  Reference issues are checked again only by a full check, as before.
- **`reopen-needed` checks the folder again.** A changed manifest, or the folder itself gone, runs the Repair Center's full check under the lock the session holds. A `.lock` gone or replaced means the session's lock may no longer be its own: the session releases it (a release removes only its own unchanged lock), then opens the folder again without one, so it is writable if the lock is free and read-only if another process holds it. A folder that no longer opens, or whose check throws, is closed, and `state()` says why, as at start (`failed` for a throw).
- **Changes are signals.** `workspace.changes` is a subscription that yields `{ changed: 'state' | 'issues' | 'data' }`: the session state changed (a check, a close), the Repair Center's list changed, or the index took an outside edit. No path and no content cross it; the renderer refetches what it shows.
- **The sync note is in the state.** An open folder's state has `syncNote`: the sync service of a folder inside one whose note wasn't dismissed yet, else null; never for the demo. `workspace.dismissSyncNote` marks it shown (`markSyncNoteShown`) and clears it. It counts as shown when dismissed, not when first sent, so a crash before the person read it doesn't use it up.
- **The window title comes from the page.** The renderer sets the page title to `<workspace name> — career-aid` in the UI language, and Electron uses it as the window title (M1.16b). The main process needs no translations for it.

## Consequences

- `OpenFolderState` gains `accent` and `syncNote`; `switchTo` answers `SwitchResult`, an `ActionResult` or `not-known`, so the welcome screen's outcomes stay as they were.
- The state's accent comes from `accentFor(path)`: the entry's colour, or the one its first `recordOpen` will give it, so the open needn't wait for the config to be saved (decision 0041).
- Watcher updates arrive outside the session's queue and are applied in it, one at a time. An update from a watcher already closed is dropped.
- A fix still checks the whole folder again (decision 0043); the watcher's updates don't replace that yet.
- M1.16b adds the switcher's menu and Settings → Workspaces on top of these procedures; neither sends a path that isn't in the list.
- M1.16b added `workspace.show({ path })`: it shows a listed folder in the file manager, in its parent folder (main process, only while it is a folder; opening it could start a program, as a macOS app bundle is a folder), so Settings → Workspaces sends no path that isn't in the list either. `takeOver` now names its target, `open` (the read-only folder's banner) or `offered` (the folder a failed open or switch offered it for): with the shell open, both can be waiting at once.
