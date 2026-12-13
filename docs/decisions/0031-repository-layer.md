# 0031 — Repository layer and creating a data folder

Status: accepted · 2026-12-13 · Roadmap: M1.5, M1.9, M1.14 · Spec: §4, §5 · Amends: [0029](0029-platform-and-file-io.md) (Platform members, missing root) · Builds on: [0026](0026-yaml-read-and-write-libraries.md), [0028](0028-data-file-schemas.md), [0030](0030-data-folder-lock.md)

## Context

M1.5 puts typed reads and writes on top of the file API (decision 0029). It also covers creating a new data folder (spec §4 "First run"): the layout, the rule that the app MUST refuse its own source tree or install folder, and the SHOULD warning for a folder inside a git repository with a remote. The spec says nothing about how a file is named by its key, what a failed read reports, how edits keep hand-written comments, or where the location check lives. The owner chose all five recommendations in the M1.5 question round on 2026-12-13.

## Decision

- **Typed keys from the path templates.** Each `DATA_FILES` path names its placeholders (`jobs/<job-id>/job.yaml`, `searches/runs/<yyyy-mm-dd>-<run-id>.yaml`, `usage/<yyyy-mm>.jsonl`). A template-literal type turns them into the key (`FileKey<'job'>` is `{ 'job-id': string }`; a single file takes `{}`), and `pathFor` checks each part: `*-id` must be a ULID, `yyyy-mm-dd` a day, `yyyy-mm` a month. A key can't carry a slash or `..`. `createRepository(folder)` (`packages/core/src/repository/`) offers `read(kind, key)`, `write(kind, key, value)` and `list(kind)`. `list` walks only folders and files whose names fit the template, so `applications/contacts.yaml` isn't taken for an application, and a stray `jobs/notes.md` is skipped.
- **A write is checked first.** `write` parses the value with the kind's schema and writes the parsed result. If it doesn't fit, nothing is written. Missing parent folders are created, then the file is written with `writeAtomic`. Writes go through the folder the lock returned (decision 0030), so a read-only folder fails with `read-only`.
- **Edits keep comments (decision 0026).** JSON files are written as indented JSON with a final newline, and JSON Lines one object per line; the usage log is read and written as a whole list until the cost log needs appends. A YAML file that exists is updated by `updateYaml`. It parses the file with `yaml`'s `parseDocument` and merges the new value in: unchanged values keep their nodes (comments, key order, quoting), maps are compared key by key, lists item by item, and new keys go at the end. A property test checks that the result always reads back as the new value. If the existing file isn't valid YAML, the write fails with `parse` instead of overwriting it: a broken file is quarantined (M1.9), never replaced.
- **Typed read errors, no quarantine yet.** A failed read throws a `RepositoryError` with the path and a code: `not-found`, `parse` (with the line, if the parser gives one) or `schema` (each issue's field path, code and Zod message). The parser's own message is dropped because it can quote the file. For JSON Lines, `line` names the bad entry. Moving files to `.quarantine/` stays with validation on open (M1.9).
- **Create flow in core.** `createDataFolder(platform, chosen, fields)`:
  - checks the manifest fields before it touches the disk;
  - uses the chosen folder if it is missing or empty, otherwise a `career-aid` subfolder, which must itself be missing or empty (`not-empty`), and refuses a file in the way (`not-a-directory`);
  - checks both places against the app's own folders;
  - takes the lock before it writes anything (`locked` if another process got there first);
  - creates `LAYOUT_DIRS` (`ensureLayout`, which validation step 3 reuses; `.backups/` and `.quarantine/` are made by the steps that fill them) and writes the manifest with `schemaVersion` `SCHEMA_VERSION` (1);
  - returns the root, the write lock, a repository and its warnings (`git-remote`), and releases the lock again if a later step fails.

  `LAYOUT_DIRS` matches `examples/jane-doe`, and a test keeps the two equal.
- **Location check through `Platform`.** `Platform` grows by `joinPath(base, name)` and `inspectLocation(path) → { insideApp, gitRemote }`. NodePlatform resolves the real path, symlinks included, as far as it exists, and compares it with the app's folders. Case is ignored on macOS (and on Windows, where `path.relative` already ignores it). The main process passes those folders in: `appDirsFor` gives the repository root in development, and the executable's folder and resources when packaged (on macOS the whole `.app` bundle too). For the git warning, NodePlatform walks up to the nearest `.git` and reads its `config` for a `[remote "…"]` section, following a worktree's or submodule's `.git` file and `commondir`. It doesn't run `git`. A config it can't read counts as no remote, since this only decides a warning. Only **create** checks the location: opening an existing folder doesn't, so the example data still opens in development.
- **Missing roots.** `NodePlatform.folder(root)` for a root that doesn't exist yet answers `kindOf('')` with null and lets `mkdir('')` create it with its parents. Its real location stands in from the nearest existing ancestor, which is safe because a missing folder holds no symlinks. `InMemoryPlatform` keeps all roots on one map keyed by absolute path, so a folder and its subfolder see the same files, as on a disk. A root and its parents exist there as soon as `folder()` is called.

## Consequences

- Nothing in the app calls the repository yet. M1.14 (first run) wires `createNodePlatform({ appDirs: appDirsFor(…) })` and shows the git-remote warning, the refusals and their copy. M1.9 builds validation on open from `read`, `list` and `ensureLayout`, and adds quarantine.
- A data folder chosen inside a git repository without a remote gets no warning. M1.6 makes the data folder its own repository for version history, which is a different case.
- `updateYaml` compares lists position by position. A comment stays with its position, so in a reordered list it ends up on whichever item now sits there. A removed key or item takes its comment with it.
- A run log's or usage file's key parts are only checked for shape. Whether a run's date matches its id's timestamp isn't checked.
