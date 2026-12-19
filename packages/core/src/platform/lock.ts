// The data-folder lock (spec §4 "Writing safely", decision 0030). A process creates `.lock`
// exclusively before it writes. A lock left by a process that no longer runs on this computer, or
// one that can't be parsed, is stale: it is cleared and reported, so the caller can log it. Any
// other lock opens the folder read-only, with the reason.
import { z } from 'zod';

import { jsonText } from '../json';
import { ISODateTime } from '../schema/shared';
import { GIT_DIR, wrapRepo } from './git';
import {
  type DataFolder,
  FileError,
  type Platform,
  readTextIfExists,
  wrapFolder,
} from './platform';

export const LOCK_PATH = '.lock';

export const LockFile = z.strictObject({
  app: z.literal('career-aid'),
  pid: z.int().positive(),
  hostname: z.string().min(1),
  /** When the holding process started. */
  startedAt: ISODateTime,
});
export type LockFile = z.infer<typeof LockFile>;

/** The text of `.lock` for a holder: indented JSON, one line per field. */
export const lockText = (lock: LockFile): string => jsonText(lock);

/**
 * Another process holds the lock. `held-here`: a running process on this computer (this one
 * included, if it opened the folder already); `held-elsewhere`: another computer.
 */
export const LockHeldReason = z.strictObject({
  kind: z.enum(['held-here', 'held-elsewhere']),
  holder: LockFile,
});
export type LockHeldReason = z.infer<typeof LockHeldReason>;

/** The folder's data format is newer than this app's: "update the app" (decision 0034). */
export const NewerSchemaReason = z.strictObject({
  kind: z.literal('newer-schema'),
  /** The folder's `schemaVersion`. */
  found: z.int(),
  /** The newest version this app reads (`SCHEMA_VERSION`). */
  supported: z.int(),
});
export type NewerSchemaReason = z.infer<typeof NewerSchemaReason>;

/** Why a folder opened read-only. */
export const ReadOnlyReason = z.union([LockHeldReason, NewerSchemaReason]);
export type ReadOnlyReason = z.infer<typeof ReadOnlyReason>;

/** A lock that was removed on the way: the caller writes a log entry for it. */
export interface ClearedLock {
  why: 'dead-process' | 'unreadable' | 'taken-over';
  /** The lock as parsed; null if it couldn't be parsed. */
  holder: LockFile | null;
}

export type LockResult =
  | {
      mode: 'write';
      /**
       * The data folder. Writes fail with `read-only` once the lock is released, or once `.lock`
       * no longer holds this process's lock (another process took it over).
       */
      folder: DataFolder;
      cleared?: ClearedLock;
      /** Remove the lock; false if it was already gone or someone else's by now. */
      release(): Promise<boolean>;
    }
  | {
      mode: 'read-only';
      /** The data folder; every write fails with `read-only`. */
      folder: DataFolder;
      reason: LockHeldReason;
      cleared?: ClearedLock;
      /**
       * Remove the lock this result was made with and take it (the banner's Take over). If the
       * lock changed since, nothing is removed and the result is read-only with the new reason.
       */
      takeOver(): Promise<LockResult>;
    };

export type WriteLock = Extract<LockResult, { mode: 'write' }>;
export type ReadOnlyLock = Extract<LockResult, { mode: 'read-only' }>;

// Each round either takes the lock, finds a holder, or clears a stale lock and tries again.
// Only a lock that keeps changing under us needs more than two rounds.
const MAX_ROUNDS = 5;

/** Take the folder's lock, clearing a stale one, or open the folder read-only (spec §4). */
export async function acquireLock(platform: Platform, folder: DataFolder): Promise<LockResult> {
  const self = platform.process();
  const own: LockFile = {
    app: 'career-aid',
    pid: self.pid,
    hostname: self.hostname,
    startedAt: self.startedAt.toISOString(),
  };
  const ownText = lockText(own);
  let cleared: ClearedLock | undefined;

  for (let round = 0; round < MAX_ROUNDS; round++) {
    try {
      await folder.createExclusive(LOCK_PATH, ownText);
      return held(folder, ownText, cleared);
    } catch (error) {
      if (!(error instanceof FileError && error.code === 'exists')) throw error;
    }

    // A lock that isn't UTF-8 fails here with `not-utf8`: it is neither ours to clear nor a holder.
    const text = await readTextIfExists(folder, LOCK_PATH);
    if (text === null) continue; // released between our create and our read
    const holder = parseLock(text);
    if (holder !== null) {
      if (holder.hostname.toLowerCase() !== own.hostname.toLowerCase()) {
        return readOnly(platform, folder, { kind: 'held-elsewhere', holder }, text, cleared);
      }
      // Our own pid is alive only as this run; with another start time it's an earlier run's.
      const alive =
        holder.pid === own.pid
          ? holder.startedAt === own.startedAt
          : platform.isProcessAlive(holder.pid);
      if (alive) return readOnly(platform, folder, { kind: 'held-here', holder }, text, cleared);
    }
    if (await folder.removeIfUnchanged(LOCK_PATH, text)) {
      cleared = { why: holder === null ? 'unreadable' : 'dead-process', holder };
    }
  }
  throw new FileError('io', LOCK_PATH, {
    cause: new Error(`The lock kept changing over ${String(MAX_ROUNDS)} attempts`),
  });
}

function parseLock(text: string): LockFile | null {
  try {
    const parsed = LockFile.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function held(folder: DataFolder, ownText: string, cleared: ClearedLock | undefined): LockResult {
  let holding = true;
  // Before each write: still holding, and `.lock` is still ours (not taken over by another app).
  const guarded = writeGuard(folder, async (path) => {
    if (holding && (await readTextIfExists(folder, LOCK_PATH)) === ownText) return;
    holding = false;
    throw new FileError('read-only', path);
  });
  return {
    mode: 'write',
    folder: guarded,
    ...(cleared && { cleared }),
    async release() {
      if (!holding) return false;
      holding = false;
      try {
        return await folder.removeIfUnchanged(LOCK_PATH, ownText);
      } catch (error) {
        holding = true; // the lock is still there: let a retry try again
        throw error;
      }
    },
  };
}

function readOnly(
  platform: Platform,
  folder: DataFolder,
  reason: LockHeldReason,
  text: string,
  cleared: ClearedLock | undefined,
): LockResult {
  return {
    mode: 'read-only',
    folder: readOnlyFolder(folder),
    reason,
    ...(cleared && { cleared }),
    async takeOver() {
      const removed = await folder.removeIfUnchanged(LOCK_PATH, text);
      const next = await acquireLock(platform, folder);
      return removed && next.mode === 'write'
        ? { ...next, cleared: { why: 'taken-over', holder: reason.holder } }
        : next;
    },
  };
}

/** The folder with every write, git's included, failing with `read-only`. Reads pass through. */
export function readOnlyFolder(folder: DataFolder): DataFolder {
  return writeGuard(folder, (path) => Promise.reject(new FileError('read-only', path)));
}

/** The folder with every write, git's included, first passing `check`. Reads pass straight through. */
function writeGuard(folder: DataFolder, check: (path: string) => Promise<void>): DataFolder {
  return wrapFolder(folder, {
    async writeAtomic(path, text) {
      await check(path);
      return folder.writeAtomic(path, text);
    },
    async writeAtomicBytes(path, bytes) {
      await check(path);
      return folder.writeAtomicBytes(path, bytes);
    },
    async mkdir(dir) {
      await check(dir);
      return folder.mkdir(dir);
    },
    async createExclusive(path, text) {
      await check(path);
      return folder.createExclusive(path, text);
    },
    async removeIfUnchanged(path, expected) {
      await check(path);
      return folder.removeIfUnchanged(path, expected);
    },
    async removeBackup(path) {
      await check(path);
      return folder.removeBackup(path);
    },
    async moveToQuarantine(path, dest) {
      await check(dest);
      return folder.moveToQuarantine(path, dest);
    },
    git() {
      const repo = folder.git();
      return wrapRepo(repo, {
        async init() {
          await check(GIT_DIR);
          return repo.init();
        },
        async commitAll(message, at) {
          await check(GIT_DIR);
          return repo.commitAll(message, at);
        },
      });
    },
  });
}
