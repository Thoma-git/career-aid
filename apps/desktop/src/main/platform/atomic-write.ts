// Atomic file replacement (spec §4 "Writing safely", decision 0005): write a temp file next to the
// target, fsync it, rename it over the target, then fsync the folder so the rename itself survives
// a crash. Windows refuses a rename while another process (antivirus, indexer, sync client) has
// the file open, so the rename is retried there on EPERM and EBUSY (and EACCES, which the same
// case can give).
import { open, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { codeOf } from '../error-tag';

/** The filesystem calls the write makes; tests swap them to check order and failures. */
export interface AtomicWriteOps {
  /** Create the file exclusively, write the content (text as UTF-8) and fsync it. */
  writeAndSync(path: string, content: string | Uint8Array): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  syncDir(dir: string): Promise<void>;
  remove(path: string): Promise<void>;
  sleep(ms: number): Promise<void>;
}

/** Waits between rename attempts on Windows: eight attempts over about 1.3 s. */
export const RENAME_RETRY_DELAYS_MS = [10, 20, 40, 80, 160, 320, 640] as const;

const RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);

// Filesystems that can't fsync a folder (some FUSE, SMB and exFAT mounts) say so with these.
const NO_DIR_SYNC_CODES = new Set(['EINVAL', 'ENOTSUP', 'EISDIR']);

const nodeOps: AtomicWriteOps = {
  // `flush` fsyncs the file before the call resolves.
  writeAndSync: (path, content) =>
    writeFile(path, content, { encoding: 'utf8', flag: 'wx', flush: true }),
  rename,
  async syncDir(dir) {
    const handle = await open(dir, 'r');
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  },
  remove: unlink,
  sleep: async (ms) => {
    await sleep(ms);
  },
};

/**
 * Replace `target` with `content` through the temp file `temp` (which must not exist yet). If writing
 * or renaming fails, the target is untouched and the temp file is removed, unless it was someone
 * else's to begin with. A failed folder sync after the rename is the one error that comes after.
 */
export async function writeFileAtomic(
  target: string,
  temp: string,
  content: string | Uint8Array,
  { os = process.platform, ops = nodeOps }: { os?: NodeJS.Platform; ops?: AtomicWriteOps } = {},
): Promise<void> {
  try {
    await ops.writeAndSync(temp, content);
    await renameWithRetry(temp, target, os, ops);
  } catch (error) {
    // EEXIST comes only from the exclusive create: that file isn't ours, so leave it alone.
    if (codeOf(error) !== 'EEXIST') await ops.remove(temp).catch(() => undefined);
    throw error;
  }
  await syncDirs([dirname(target)], os, ops);
}

/**
 * Fsync folders after a rename. Folders can't be opened for fsync on Windows; NTFS journals the
 * rename itself. Elsewhere the change is in place by now: a filesystem without folder fsync is no
 * reason to report a failure, but any other error (EIO) is, although the rename already happened.
 */
async function syncDirs(
  dirs: Iterable<string>,
  os: NodeJS.Platform,
  ops: AtomicWriteOps,
): Promise<void> {
  if (os === 'win32') return;
  for (const dir of dirs) {
    try {
      await ops.syncDir(dir);
    } catch (error) {
      if (!NO_DIR_SYNC_CODES.has(codeOf(error) ?? '')) throw error;
    }
  }
}

/**
 * Move a file within one filesystem: rename it (retried on Windows like a write), then fsync both
 * folders so the move survives a crash. Used for quarantine (decision 0036).
 */
export async function moveFile(
  from: string,
  to: string,
  { os = process.platform, ops = nodeOps }: { os?: NodeJS.Platform; ops?: AtomicWriteOps } = {},
): Promise<void> {
  await renameWithRetry(from, to, os, ops);
  await syncDirs(new Set([dirname(to), dirname(from)]), os, ops);
}

async function renameWithRetry(
  from: string,
  to: string,
  os: NodeJS.Platform,
  ops: AtomicWriteOps,
): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await ops.rename(from, to);
      return;
    } catch (error) {
      const delay = RENAME_RETRY_DELAYS_MS[attempt];
      if (os !== 'win32' || !RETRY_CODES.has(codeOf(error) ?? '') || delay === undefined) {
        throw error;
      }
      await ops.sleep(delay);
    }
  }
}
