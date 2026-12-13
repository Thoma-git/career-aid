# 0029 — Platform interface and data-folder file I/O

Status: accepted · 2026-12-13 · Roadmap: M1.3, M1.4, M1.5, M1.10 · Spec: §3, §4 · Amends: [0005](0005-files-and-in-memory-index.md) (ids) · Builds on: [0016](0016-workspace-conventions.md), [0027](0027-data-schema-conventions.md)

## Context

Spec §3 says core, ai and render reach the outside world only through a `Platform` interface, with `NodePlatform` in the app and an in-memory version in tests. Spec §4 sets the rules for writing safely: atomic writes, and no access outside the data folder. M1.3 is the first step that needs the interface. It had to settle how ids are made, what shape the file API has, how far path safety goes, and how much of the interface to define now. The owner chose all three recommendations in the M1.3 question round on 2026-12-13.

## Decision

- **Grown step by step.** `Platform` (in `packages/core/src/platform/`) has only what M1.3 needs: `now()`, `randomBytes(n)` and `folder(root)`. The lock (M1.4), the watcher (M1.10), the keychain, HTTP and the Typst CLI join it in their own steps. There is no delete method: nothing may delete user data yet, and the step that needs one (quarantine moves, discard after confirmation) adds it with its own rules.
- **A rooted file API.** `platform.folder(root)` takes an absolute path and returns a `DataFolder`: `readText`, `writeAtomic`, `list`, `kindOf`, `mkdir`. Paths are relative with forward slashes (the `RelativePath` schema); `""` names the folder itself for `list`, `kindOf` and `mkdir`. Text only, UTF-8; a file that isn't valid UTF-8 fails with `not-utf8` instead of being read with replacement characters that a later write would save. Binary files join when a step needs them (documents, zip backups). Failures are a `FileError` with a code (`invalid-path`, `outside-folder`, `not-found`, `not-a-file`, `not-a-directory`, `not-utf8`, `io`) and the relative path; messages hold no file content.
- **Path safety in two layers.** Core refuses absolute paths, `.` and `..`, empty segments, backslashes, colons (drive letters, alternate data streams) and control characters. `NodePlatform` also resolves symlinks: the real location of the path, or of its nearest existing ancestor, must be inside the folder's real location. A symlink inside the folder that points inside works; one that leads out is refused for every operation. A write over a symlink replaces the link, never the file it points to. Races between the check and the operation are accepted: the app is the only writer while it holds the lock (M1.4).
- **Atomic write** (`apps/desktop/src/main/platform/atomic-write.ts`): create `<file>.tmp-<ulid>` exclusively, write, fsync, rename over the target, fsync the parent folder. On Windows the folder fsync is skipped (folders can't be opened for it) and the rename is retried on `EPERM` and `EBUSY`, eight attempts over about 1.3 s. On failure the target is untouched and the temp file is removed, unless the exclusive create found someone else's file there. The parent folder must exist; the repository layer (M1.5) creates the layout.
- **Ids from our own encoder.** A ULID is encoded in core from `Platform.now()` and 10 bytes of `Platform.randomBytes()` (`newId(platform)`), instead of the `ulid` package that decision 0005 named. Core stays free of a dependency that reaches for Node's crypto, and `InMemoryPlatform` (seeded randomness, a clock that moves only when told) gives repeatable ids. Ids aren't monotonic within one millisecond; nothing needs that.
- **One contract, two implementations.** `describeDataFolderContract` (`@career-aid/core/testing`) runs the same tests against `InMemoryPlatform` and `NodePlatform` on temporary folders, so the test double can't drift from the real thing.

## Consequences

- `apps/desktop` depends on `@career-aid/core` (a dev dependency, so electron-vite bundles the source). `NodePlatform` isn't wired into the app yet; the repository layer (M1.5) is its first user.
- Symlink tests are skipped on Windows, where creating links needs developer mode; the checks run the same code there.
- New files get the default permissions of the user's umask, and a write replaces the file's mode with them. If that matters later (for example for a shared machine), the atomic write is the one place to change.
