// Atomic file replacement (spec §4 "Writing safely", decision 0005): write a temp file next to the
// target, fsync it, rename it over the target, then fsync the folder so the rename itself survives
// a crash. Windows refuses a rename while another process (antivirus, indexer, sync client) has
// the file open, so the rename is retried there on EPERM and EBUSY.
import { open, rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';

/** The filesystem calls the write makes; tests swap them to check order and failures. */
export interface AtomicWriteOps {
  /** Create the file exclusively, write the text as UTF-8 and fsync it. */
  writeAndSync(path: string, text: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  syncDir(dir: string): Promise<void>;
  remove(path: string): Promise<void>;
  sleep(ms: number): Promise<void>;
}

/** Waits between rename attempts on Windows: eight attempts over about 1.3 s. */
export const RENAME_RETRY_DELAYS_MS = [10, 20, 40, 80, 160, 320, 640] as const;

const RETRY_CODES = new Set(['EPERM', 'EBUSY']);

const nodeOps: AtomicWriteOps = {
  async writeAndSync(path, text) {
    const handle = await open(path, 'wx');
    try {
      await handle.writeFile(text, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
  },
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
  sleep: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};

/** The Node error code (`ENOENT`, `EBUSY` …) of a thrown value, if it has one. */
export const codeOf = (error: unknown): string | undefined =>
  error instanceof Error && 'code' in error ? String(error.code) : undefined;

/**
 * Replace `target` with `text` through the temp file `temp` (which must not exist yet). On failure
 * the target is untouched and the temp file is removed, unless it was someone else's to begin with.
 */
export async function writeFileAtomic(
  target: string,
  temp: string,
  text: string,
  { os = process.platform, ops = nodeOps }: { os?: NodeJS.Platform; ops?: AtomicWriteOps } = {},
): Promise<void> {
  try {
    await ops.writeAndSync(temp, text);
    await renameWithRetry(temp, target, os, ops);
  } catch (error) {
    // EEXIST comes only from the exclusive create: that file isn't ours, so leave it alone.
    if (codeOf(error) !== 'EEXIST') await ops.remove(temp).catch(() => undefined);
    throw error;
  }
  // Folders can't be opened for fsync on Windows; NTFS journals the rename itself.
  if (os !== 'win32') await ops.syncDir(dirname(target));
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
