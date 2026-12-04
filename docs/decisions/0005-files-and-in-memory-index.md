# 0005 — Files and an in-memory index; no SQLite in v1

Status: accepted · 2026-12-04 · Research: [2026-12-tech-stack.md](../research/2026-12-tech-stack.md)

## Context

The spec kept an SQLite index (`app.db`) next to the files. Research found two problems:

- `tauri-plugin-sql` transactions are broken, and the data is small (hundreds of jobs).
- The spec contradicts itself: it logs AI costs in `app.db` while promising that deleting `app.db` loses nothing.

## Decision

- **Index.** On open, the main process reads all YAML and Markdown files once (validation needs this anyway). It builds typed in-memory maps and a MiniSearch full-text index, and caches them in a disposable `.cache/` folder keyed by path, mtime, size and hash. Deleting `.cache/` loses nothing.
- **Usage log.** The AI cost log and the search quota counters move to `usage/<yyyy-mm>.jsonl` in the data folder.
- **File safety:**
  - Our own atomic-write module: write a temp file `<file>.tmp-<ulid>`, fsync it, rename it over the target, then fsync the parent directory. On Windows, retry the rename on `EPERM` or `EBUSY`.
  - `.lock` is created exclusively and holds the pid, hostname and start time.
  - A chokidar watcher ignores the app's own writes (by hash), temp files, `.lock`, `.cache/`, `.backups/` and `.quarantine/`.
- **File formats:**
  - YAML is handled by the `yaml` package, whose Document API keeps comments and key order.
  - Schemas are written in Zod 4 and exported natively to JSON Schema.
  - Ids come from `ulid`, and SHA-256 hashes from `node:crypto`.
- **History and backups.** Version history uses the system `git`, called with fixed argument lists. Zip backups use fflate.
- **Status rules.** Application and round status use a hand-written typed transition table (no XState), tested exhaustively.

## Consequences

- No database driver, and no second store to keep in sync.
- Spike S6 (M0) opens a folder scaled to 500 jobs. If that is too slow, parsing moves to the utility process. SQLite (through a Node driver) can be added later, as a cache only.
- The repair fixture "corrupt `app.db`" becomes "corrupt index cache".
