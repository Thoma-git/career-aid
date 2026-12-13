// The data-folder lock (spec §4 "Writing safely", decision 0030). A process creates `.lock`
// exclusively before it writes. A lock left by a process that no longer runs on this computer, or
// one that can't be read, is stale: it is cleared and reported, so the caller can log it. Any other
// lock opens the folder read-only, with the reason.
import { z } from 'zod';

import { ISODateTime } from '../schema/shared';
import { type DataFolder, FileError, type Platform } from './platform';

export const LOCK_PATH = '.lock';

export const LockFile = z.strictObject({
  app: z.literal('career-aid'),
  pid: z.int().positive(),
  hostname: z.string().min(1),
  /** When the holding process started. */
  startedAt: ISODateTime,
});
export type LockFile = z.infer<typeof LockFile>;

/** Why a folder opened read-only. `text` is the lock as read, for {@link takeOverLock}. */
export interface ReadOnlyReason {
  /** `held-here`: a running process on this computer; `held-elsewhere`: another computer. */
  kind: 'held-here' | 'held-elsewhere';
  holder: LockFile;
  text: string;
}

/** A lock that was cleared on the way to taking it: the caller writes a log entry for it. */
export interface ClearedLock {
  why: 'dead-process' | 'unreadable' | 'taken-over';
  /** The lock as parsed; null if it couldn't be read. */
  holder: LockFile | null;
}

export type LockResult =
  | {
      mode: 'write';
      /** The data folder; writes fail with `read-only` once the lock is released. */
      folder: DataFolder;
      cleared?: ClearedLock;
      /** Remove the lock; false if it was already gone or someone else's by now. */
      release(): Promise<boolean>;
    }
  | {
      mode: 'read-only';
      /** The data folder; every write fails with `read-only`. */
      folder: DataFolder;
      reason: ReadOnlyReason;
    };

// Each round either takes the lock, finds a live holder, or clears a stale lock and tries again.
// Only a lock that keeps changing under us needs more than two rounds.
const MAX_ROUNDS = 5;

/** Take the folder's lock, clearing a stale one, or open the folder read-only (spec §4). */
export async function acquireLock(platform: Platform, folder: DataFolder): Promise<LockResult> {
  return acquire(platform, folder, undefined);
}

/**
 * Clear the lock a read-only folder was shown with and take it. If the lock changed since, nothing
 * is cleared and the folder stays read-only with the new reason.
 */
export async function takeOverLock(
  platform: Platform,
  folder: DataFolder,
  shown: ReadOnlyReason,
): Promise<LockResult> {
  const removed = await folder.removeIfUnchanged(LOCK_PATH, shown.text);
  return acquire(
    platform,
    folder,
    removed ? { why: 'taken-over', holder: shown.holder } : undefined,
  );
}

async function acquire(
  platform: Platform,
  folder: DataFolder,
  cleared: ClearedLock | undefined,
): Promise<LockResult> {
  const self = platform.process();
  const own: LockFile = {
    app: 'career-aid',
    pid: self.pid,
    hostname: self.hostname,
    startedAt: self.startedAt.toISOString(),
  };
  const ownText = `${JSON.stringify(own, null, 2)}\n`;

  for (let round = 0; round < MAX_ROUNDS; round++) {
    try {
      await folder.createExclusive(LOCK_PATH, ownText);
      return held(folder, ownText, cleared);
    } catch (error) {
      if (!(error instanceof FileError && error.code === 'exists')) throw error;
    }

    const text = await readLock(folder);
    if (text === null) continue; // released between our create and our read
    const holder = parseLock(text);
    let why: ClearedLock['why'];
    if (holder === null) {
      why = 'unreadable';
    } else if (holder.hostname.toLowerCase() !== own.hostname.toLowerCase()) {
      return readOnly(folder, { kind: 'held-elsewhere', holder, text });
    } else if (holder.pid === own.pid) {
      if (holder.startedAt === own.startedAt) {
        throw new Error('This process already holds the lock on this folder');
      }
      why = 'dead-process'; // an earlier run whose pid this process now has
    } else if (platform.isProcessAlive(holder.pid)) {
      return readOnly(folder, { kind: 'held-here', holder, text });
    } else {
      why = 'dead-process';
    }
    if (await folder.removeIfUnchanged(LOCK_PATH, text)) cleared = { why, holder };
  }
  throw new FileError('io', LOCK_PATH);
}

async function readLock(folder: DataFolder): Promise<string | null> {
  try {
    return await folder.readText(LOCK_PATH);
  } catch (error) {
    if (error instanceof FileError && error.code === 'not-found') return null;
    // Bytes that aren't UTF-8 are as unreadable as bad JSON: read them as an unparseable lock.
    if (error instanceof FileError && error.code === 'not-utf8') return '�';
    throw error;
  }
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
  const guarded = writeGuard(folder, () => holding);
  return {
    mode: 'write',
    folder: guarded,
    ...(cleared && { cleared }),
    async release() {
      if (!holding) return false;
      holding = false;
      return folder.removeIfUnchanged(LOCK_PATH, ownText);
    },
  };
}

function readOnly(folder: DataFolder, reason: ReadOnlyReason): LockResult {
  return { mode: 'read-only', folder: writeGuard(folder, () => false), reason };
}

/** The folder with every write refused while `canWrite()` is false. Reads pass through. */
function writeGuard(folder: DataFolder, canWrite: () => boolean): DataFolder {
  const check = (path: string) => {
    if (!canWrite()) throw new FileError('read-only', path);
  };
  return {
    root: folder.root,
    readText: (path) => folder.readText(path),
    list: (dir) => folder.list(dir),
    kindOf: (path) => folder.kindOf(path),
    async writeAtomic(path, text) {
      check(path);
      return folder.writeAtomic(path, text);
    },
    async mkdir(dir) {
      check(dir);
      return folder.mkdir(dir);
    },
    async createExclusive(path, text) {
      check(path);
      return folder.createExclusive(path, text);
    },
    async removeIfUnchanged(path, expected) {
      check(path);
      return folder.removeIfUnchanged(path, expected);
    },
  };
}
