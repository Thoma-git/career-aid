# Changelog

All notable changes to career-aid are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the app uses [Semantic Versioning](https://semver.org/). The data folder's `schemaVersion` is versioned separately; a release that changes it says so here.

## [Unreleased]

### Added

- A welcome screen on first start: choose the language, then create a data folder, open one, or try the app with Jane Doe's example data. If a folder can't be used, the reason shows under your choice, with a fix where there is one: write a new `career-aid.json`, or take over a folder another career-aid has open. A last folder that didn't reopen is named there.
- A banner at the top says when a folder opened read-only (another career-aid has it open, with **Take over**; or a newer version saved it) and when you're looking at the example data, with **Create your own workspace**.
- A Repair Center lists what was wrong when a data folder opened: each problem in plain words, the file, where an unreadable file was set aside, and its fixes: accept the suggested fix, restore from the newest backup, open the file in your editor or show it in the file manager, revalidate, or discard after a confirmation. Nothing is deleted. It appears in the sidebar with a count while problems exist, and the rest of the app keeps working.
- While a data folder is open, the app notices files you edit outside it. A file an edit breaks appears in the Repair Center right away and stays where it is; once fixed, it leaves the list. If another program removes the folder's manifest or its lock, the app checks the folder again: it takes its lock back or opens read-only, or closes the folder and says why.
- When a page fails, the app shows an error screen with Try again and Go to Home instead of a blank page; the sidebar keeps working.
- If your theme or language choice can't be saved, a notice says so once; the choice still applies until you close the app.

### Changed

- Secondary buttons have a stronger fill (darker in light mode, lighter in dark mode), so they stand out from plain (ghost) buttons on the page, on cards and in dialogs.
- Every button darkens (light mode) or lightens (dark mode) while you hold it down, so a press is visible.
- Hovering a plain (ghost) button or a menu item shows a clear fill on the page, on cards and in dialogs, in light and dark mode. Grey badges are a shade darker in light mode.
- Destructive buttons (such as Delete in a confirmation) keep a readable label at rest, hovered and pressed: a deeper red in light mode, a light red on a dark red tint in dark mode. Red error text and icons follow the same colours.
- Dialog footers no longer have a grey band, so a hovered button there shows clearly.

### For developers

- Core can apply the suggested fixes of the reference checks (`applyFix`, `restoreSources`): restore a missing job or snapshot file from a backup or the version history (a snapshot file only from a copy with the recorded hash), remove a dangling reference from a CV variant, or set a file's `id` to its folder name (a job's applications that used the old id follow). Each re-reads the file first and answers `stale` if the issue changed, or `blocked` if a folder or link stands where a restore would write. `Backups.readFile` and `History.readAt` read one file without restoring it.
- The workspace session lists known folders with an accent colour (`workspace.known`), switches to one (`workspace.switchTo`, only a listed path), forgets one (`workspace.forget`, files untouched), keeps the one-time sync note until `workspace.dismissSyncNote`, and sends change signals over the `workspace.changes` subscription (decision 0044).
- Renderer errors are logged in the main process by class and code only (`system.reportError`, capped per run).
- IPC procedures need an output schema; inputs may contain only strict objects and plain values at any depth (no records, `any` or `unknown`).
- The Claude Code hook runs the privacy guard in the repository a commit targets (`git -C dir`, `cd dir && git commit`) and blocks when it can't tell which one.
- A test proves the i18n check fails on a hard-coded string and a missing key; the Typst download times out after 120 s.
- `pnpm design-check` checks "surface" pairs, a component fill against page, card and popover, at 1.15:1 or more; the pressed overlay is the `extra.pressed-overlay` token.
- The surface pairs cover `muted` and `accent`, and the check lays the pressed overlay over each button fill (`top over base` in a pair) and tests it against the rest fill and the label.
- A pair can stack several layers and take a Tailwind-style opacity (`a/20 over b over c`). The check covers the destructive and outline tints (`TINTS`, pinned to `button.tsx` by `button-tints.test.ts`); `styles/app.css` draws the dark destructive tint from the new `extra.destructive-tint` token and drops the dialog footer band.
- `@career-aid/core` has Zod schemas for the shared data types and the `career-aid.json` manifest; `docs/schema/manifest.schema.json` is generated from them (`pnpm schema` rewrites it, `pnpm test` fails on drift). Unknown fields and lowercase ids are rejected (decision 0027).
- `@career-aid/core` has Zod schemas for every data file of spec §5 (profile, criteria, jobs, companies, evaluations, applications, contacts, CV variants and themes, letters, documents, saved searches, the watchlist and its state, run logs, usage lines), listed in `DATA_FILES`, each with a generated JSON Schema in `docs/schema/`. Data YAML is read with js-yaml and written with yaml through one module (`parseYaml`, `stringifyYaml`); property tests check both libraries agree on every file kind (decisions 0026, 0028).
- `@career-aid/core` has a repository layer: typed `read`, `write` and `list` per data-file kind, writes checked against the schema first, hand-written YAML comments kept on edit (`updateYaml`), and `createDataFolder`, which creates the layout, takes the lock and writes the manifest. It refuses the app's own folders and warns about a git repository with a remote (decision 0031).
- `@career-aid/core` has the `Platform` interface (clock, randomness, data-folder files) with `InMemoryPlatform` for tests and ULID generation; the desktop main process has `NodePlatform` with atomic writes and path checks that also follow symlinks. One contract suite tests both (decision 0029).
- `@career-aid/core` has the data-folder lock: `acquireLock` takes `.lock` (pid, host, start time) or opens the folder read-only with the reason, clears stale and unreadable locks and reports them for the log, and a read-only result's `takeOver()` replaces the lock that was shown to the user. Writes through a read-only or released folder, or after another process took the lock over, fail with `read-only` (decision 0030).
- `@career-aid/core` makes zip backups of a data folder with fflate (`createBackups`): a daily zip in `.backups/`, zips before migrations and restores, retention of 14 days, 4 weeks and 5 pre-operation zips, and restore of one file or the whole folder, which never deletes a file. `DataFolder` reads and writes bytes and can delete backup zips, nothing else (decision 0032).
- `@career-aid/core` has version history on the system git (`createHistory`): turn it on and off per folder (`versionHistory` in the manifest), commits after saves at most once a minute with readable messages, history per file, restore of a file or the whole folder, and a commit before migrations and restores. `DataFolder.git()` runs git with fixed arguments, ignores global config and hooks, and refuses a `.git/` whose config holds more than `git init` writes; it needs git 2.24 or later (decision 0033).
- `@career-aid/core` migrates older data folders (`migrateFolder`): a backup first (a commit with version history on, else a zip), then each migration in order, raising `schemaVersion` after each. Migrations are pure, idempotent functions per file kind; comments in YAML survive, files that don't parse are left alone and listed. A folder from a newer app is left untouched and reported, for `readOnlyFolder` and an "update the app" notice. The app's format is still version 1, so the list of migrations is empty; a sample v1 → v2 migration lives in the tests (decision 0034).
- `@career-aid/core` builds an in-memory index of a data folder (`loadIndex`, `createDataIndex`): typed maps per file kind and a MiniSearch full-text index over jobs (with posting text), applications, companies, contacts, letters, CV variants and documents. Search ignores case and accents and matches prefixes and small typos. Files that fail to read are left out and listed; `put` and `remove` change one file. A folder with 500 jobs loads in under 2 s, checked in tests on both platforms; `pnpm coverage` records that time without asserting it (decision 0035).
- `@career-aid/core` validates a data folder on open (`openDataFolder`): manifest check (offer to recreate it with `recreateManifest`), the lock right after it, migration of an older folder, missing folders recreated, every data file checked, and the index built from those that pass. Files that fail are moved to `.quarantine/<time>/` with a `reason.json` and never deleted; a folder locked by another process is checked without changes. `DataFolder.moveToQuarantine` is the only move (decision 0036).
- Validation on open also finds dangling references, each with a suggested fix (`references` in the open result, `checkReferences`): an application whose job is missing, a CV variant pointing to a deleted profile item, a snapshot file that is missing or whose hash changed, and a file whose `id` differs from its folder or file name. `DataFolder.sha256` hashes a file in chunks (decision 0037).
- `@career-aid/core` keeps the index in step with the files while a folder is open (`watchDataFolder`): outside edits are checked and reindexed after 100 ms of quiet, the app's own writes are recognised by hash, a broken edit is reported and left in place, a folder removed by hand leaves the index, and a changed manifest, a removed or replaced `.lock` or a removed folder asks for a reopen. `DataFolder.watch` uses chokidar in the main process and skips temp files, `.git/`, `.backups/` and `.quarantine/` (decision 0038).
- `@career-aid/core` remembers known data folders in the app's own config (`loadAppConfig`, `app-config.json` in `Platform.appConfigDir()`): display name, last opened, and whether the one-time sync note was shown; a broken config is quarantined, a newer one never written. `inspectLocation` reports a folder inside iCloud Drive, Dropbox, OneDrive or Google Drive, and validation on open and the watcher list sync clients' conflict copies (`conflicts`, `conflict-copy`, `conflict-copy-removed`) without touching them (decision 0039).
- `@career-aid/core` has locale presets (`presetFor`, `presetOf`): `de-CH` (the default) and `en-international` with their spec §15 defaults for spelling, currency, workload, CV, letters and dossier; de-DE, de-AT and en-CH borrow the nearest preset until M8.3 and say so. `formatDate`, `formatPlaceDate`, `formatNumber`, `formatMoney` and `formatPercent` format with `Intl` for the preset, the same in every time zone (decision 0040).
- `tests/fixtures/corruption/` holds one data folder per corruption case of spec §4 (missing manifest, invalid YAML, wrong field type, newer and older `schemaVersion`, missing directory, dangling reference, tampered snapshot, stale lock, sync conflict copy); `corruption-fixtures.test.ts` opens a temporary copy of each through `NodePlatform`, checks its outcome, and checks that no file was deleted or overwritten.
- The main process holds one open data folder (`createWorkspaceSession`, decision 0041) and serves it over the `workspace.*` procedures: state, create, open, try the example data (a temporary copy of Jane Doe, shipped as an extra resource), recreate a manifest, take over a lock, close. The folder picker runs in the main process, so no procedure takes a path. A cleared stale lock is logged; an opened folder is remembered and gets its daily backup (or opens its history); the last folder reopens at start; quitting saves history, releases the lock and removes the demo copy. `openDataFolder` accepts a write lock the caller already holds (`OpenOptions.lock`).

## [0.1.0] - 2026-12-12

The first release: an empty, secure app shell to build the job-search features on. It doesn't open or store any data yet.

### Added

- Linux installers: AppImage, deb (Ubuntu, Debian) and rpm (Fedora), with `SHA256SUMS` to check a download. The deb installs an AppArmor profile so the app can use its sandbox on Ubuntu 24.04 and later; the README shows the profile to add for the AppImage.
- The app window with a sidebar for every area (Home, Inbox, Tracker, Profile, CVs, Letters, Documents, Statistics, Repair Center, Settings), each with an empty state that says what will appear there.
- A command palette (Ctrl+K) to go to any screen, switch the theme or switch the language.
- English and German, switched in Settings → Language.
- Light, dark or system theme in Settings → Appearance; System follows your computer's setting.
- Settings → About shows the app version.
- Security from the start: the app always runs in the Chromium sandbox and quits with an explanation where the system blocks it, never running unprotected. It loads only its own pages, refuses permission requests, new windows and navigation away.
- When the app can't finish starting, it explains in English or German and quits, instead of running on without a window.

### For developers

- pnpm monorepo (`apps/desktop`, `packages/core`, `packages/ai`, `packages/render`) with TypeScript 6, ESLint 10, Prettier, knip, Vitest, fast-check, and Playwright with axe end-to-end tests on the packaged app.
- Privacy guard against real data and keys in commits, as git hooks and a Claude Code hook; CI on Linux, macOS and Windows with licence, secret and vulnerability checks.
- Tag-driven release workflow that bundles the Typst CLI from its official release with a pinned checksum.
