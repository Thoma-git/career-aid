# 0030 — Data-folder lock

Status: accepted · 2026-12-13 · Roadmap: M1.4, M1.14, M1.16 · Spec: §4 · Amends: [0029](0029-platform-and-file-io.md) (no delete method) · Builds on: [0010](0010-personal-use-least-friction.md)

## Context

Spec §4 says a process creates `.lock` exclusively, holding pid, hostname and start time, before it writes. A lock whose pid is not alive on the same host is stale and is cleared with a log entry. If the lock is held, the UI opens read-only and says why. The spec is silent on a lock from another computer, a corrupt lock, pid reuse, how "read-only" is enforced, and how a lock is removed, given that decision 0029 gave `DataFolder` no delete. The owner chose all four recommendations in the M1.4 question round on 2026-12-13.

## Decision

- **Core owns the rules.** `acquireLock(platform, folder)` (`packages/core/src/platform/lock.ts`) returns `{ mode: 'write', folder, cleared?, release() }` or `{ mode: 'read-only', folder, reason, cleared?, takeOver() }`. The `folder` it returns is the only one the app writes through. In read-only mode, after `release()`, and once `.lock` no longer holds this process's lock (someone took it over), its writes fail with the `FileError` code `read-only`. Before each write it reads `.lock` back, one small read per write. Reads always pass. A `release()` that fails can be tried again. So "take the lock before writing" is a matter of which folder object the repository layer (M1.5) gets, not a check each caller must remember.
- **The lock file.** `.lock` is JSON: `app: "career-aid"`, `pid`, `hostname`, and `startedAt`, the holding process's start time (`LockFile` schema). It is app-written and is not in `DATA_FILES`, so it has no JSON Schema in `docs/schema/`.
- **When a lock is stale.**
  - Same host (compared without case) and the pid no longer runs → stale, cleared.
  - Same host and our own pid with another start time: an earlier run whose pid this process now has → stale.
  - Our own pid and start time → **held** (`held-here`): this process opened the folder already.
  - Empty or unparseable (a crash between create and write) → stale (`unreadable`).
  - Another host → **held** (`held-elsewhere`), alive or not, because we can't check its processes.
  - Same host and the pid is alive → **held** (`held-here`).
  - A lock that isn't UTF-8 fails with `not-utf8` and is not cleared.
- **Cleared locks are reported, not logged by core.** The result, read-only included (another process may take the lock right after we cleared a stale one), carries `cleared: { why, holder }` (`dead-process`, `unreadable`, `taken-over`). The main process writes the log entry with pid, host and time, never folder content.
- **Pid reuse is accepted.** A dead holder whose pid the OS gave to another program looks alive, and the folder opens read-only. A read-only result's `takeOver()` clears exactly the lock it was made with and takes it. If the lock changed since it was shown, nothing is cleared. Taking over a live holder is safe for the data: that holder's next write finds `.lock` changed and fails with `read-only`. A write already under way when the lock changes still completes. The read-only banner offers it as **Take over** (M1.14).
- **Two narrow `DataFolder` methods** instead of a general delete: `createExclusive(path, text)` (fails with `exists`; on Node `open(…, 'wx')`, so a symlink at the path also counts as existing, then write and fsync; only a file it created and couldn't finish is removed again) and `removeIfUnchanged(path, expected)`, which deletes only while the text still matches. Only the lock uses them. Two processes that clear the same stale lock can't remove each other's new one, because the second removal sees different text. The read-compare-delete window isn't atomic. For one person's app (decision 0010) that window is accepted, like the check-then-operate race in decision 0029.
- **`Platform` grows by two members:** `process()` (pid, hostname, start time; Node uses `performance.timeOrigin`) and `isProcessAlive(pid)` (Node: `process.kill(pid, 0)`; `EPERM` counts as alive; pid 0 and below are never asked about, since they name process groups). `InMemoryPlatform` takes `pid` and `hostname` options and has `setAlive` and `shareFilesWith`, so tests can stage two processes on one folder.

## Consequences

- Nothing opens a data folder yet, so nothing takes the lock in the app. M1.14 (first run) takes it on open and shows the read-only banner with **Take over**. M1.16 releases it on switch and on quit. The banner's copy is written then: an i18n key can't exist before code uses it (decision 0024). Proposed wording:
  - Held on this computer: "Opened read-only: career-aid is already using this folder in another window (since <time>)." / "Schreibgeschützt geöffnet: career-aid nutzt diesen Ordner bereits in einem anderen Fenster (seit <Zeit>)."
  - Held on another computer: "Opened read-only: this folder is in use on <host> (since <time>)." / "Schreibgeschützt geöffnet: Dieser Ordner wird auf <Host> verwendet (seit <Zeit>)."
- **The host name stands for "this computer".** It isn't fully stable or unique. On macOS it can change with the network, so the app's own crashed lock can look `held-elsewhere` and need **Take over**. Two computers with the same name on one synced folder would clear each other's live lock. Both cases are rare for one person; if they turn up, a machine id from the app config (M1.11) can join the lock file.
- A crash leaves `.lock` behind. The next start on the same computer clears it with a log entry. Another computer opens read-only until someone presses **Take over**.
- The stale-lock fixture (M1.13) and validation step 7 (M1.9) call `acquireLock`.
