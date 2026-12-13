# 0005 — Files and an in-memory index; no SQLite in v1

Status: accepted · 2026-12-04 · Research: [2026-12-tech-stack.md](../research/2026-12-tech-stack.md) · Amended by: [0011](0011-local-models-search-path-quotas.md), [0026](0026-yaml-read-and-write-libraries.md), [0029](0029-platform-and-file-io.md)

## Context

The spec kept an SQLite index (`app.db`) next to the files. Research found two problems:

- `tauri-plugin-sql` transactions are broken, and the data is small (hundreds of jobs).
- The spec contradicts itself: it logs AI costs in `app.db` while promising that deleting `app.db` loses nothing.

## Decision

- **Index.** On open, the main process reads and validates all YAML and Markdown files once, and builds typed in-memory maps and a MiniSearch full-text index. Nothing is cached on disk in v1 (decision 0011). Revalidation from the Repair Center runs in the utility process.
- **Usage log.** The AI cost log moves to `usage/<yyyy-mm>.jsonl` in the data folder. Search quota counters are app-wide, counted per key in the app's own data directory (decision 0011).
- **File safety:**
  - Our own atomic-write module: write a temp file `<file>.tmp-<ulid>`, fsync it, rename it over the target, then fsync the parent directory. On Windows, retry the rename on `EPERM` or `EBUSY`.
  - `.lock` is created exclusively and holds the pid, hostname and start time.
  - A chokidar watcher ignores the app's own writes (by hash), temp files, `.lock`, `.git/`, `.backups/` and `.quarantine/`.
- **File formats:**
  - YAML is handled by the `yaml` package, whose Document API keeps comments and key order. Reading on open uses js-yaml instead (decision 0026).
  - Schemas are written in Zod 4 and exported natively to JSON Schema.
  - Ids come from `ulid`, and SHA-256 hashes from `node:crypto`.
- **History and backups.** Version history uses the system `git`, called with fixed argument lists. Turning it on writes a `.gitignore` in the data folder that excludes `.lock`, temp files, `.quarantine/` and `.backups/`. Zip backups use fflate.
- **Status rules.** Application and round status use a hand-written typed transition table (no XState), tested exhaustively.

## Consequences

- No database driver, and no second store to keep in sync.
- Spike S6 (M0) opens a folder scaled to 500 jobs. If that is too slow, parsing moves to the utility process first. A disposable cache, if still needed, goes under Electron's `userData` folder, never in the data folder. SQLite (through a Node driver) can be added later, as a cache only.
- The repair fixture "corrupt `app.db`" is dropped, because no index is stored.
