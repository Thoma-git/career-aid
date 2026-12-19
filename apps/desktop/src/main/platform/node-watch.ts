// The data-folder watch on Node (spec §4 "Watcher", decision 0038), with chokidar. Paths come out
// relative to the folder, with forward slashes; what core's `isWatchIgnored` skips is never even
// watched, so `.git/` and the backups cost nothing.
import { relative, sep } from 'node:path';

import {
  FileError,
  type Watch,
  type WatchEvent,
  dataPathSegments,
  isWatchIgnored,
} from '@career-aid/core';
import { watch } from 'chokidar';

const TYPES: Partial<Record<string, WatchEvent['type']>> = {
  add: 'change',
  change: 'change',
  unlink: 'remove',
  unlinkDir: 'remove-dir',
};

const slashes = (path: string) => (sep === '/' ? path : path.split(sep).join('/'));

/** Whether core takes the path: not "", nor a Windows device name and the like. */
function isDataPath(path: string): boolean {
  try {
    dataPathSegments(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Watch `realRoot`, an existing folder with symlinks resolved. Symlinks inside it are reported as
 * themselves, never followed: one that leads out of the folder must not bring its target's changes.
 */
export async function watchFolder(
  realRoot: string,
  listener: (event: WatchEvent) => void,
  onError?: (error: FileError) => void,
): Promise<Watch> {
  const watcher = watch('.', {
    cwd: realRoot,
    ignoreInitial: true,
    followSymlinks: false,
    persistent: false,
    ignored: (abs: string) => {
      const rel = slashes(relative(realRoot, abs));
      return rel !== '' && isWatchIgnored(rel);
    },
  });
  let open = true;
  watcher.on('all', (event, path) => {
    const type = TYPES[event];
    // The watched folder itself is "" (or "." on some backends): only its removal is reported.
    const rel = path === '.' ? '' : slashes(path);
    if (!open || !type) return;
    if (rel === '' ? type === 'remove-dir' : isDataPath(rel)) listener({ type, path: rel });
  });
  // An error before the first scan is done fails the watch instead of leaving it waiting.
  let starting = true;
  const ready = new Promise<void>((resolve, reject) => {
    watcher.once('ready', resolve);
    watcher.on('error', (error) => {
      const failure = new FileError('io', '', { cause: error });
      if (starting) reject(failure);
      else if (open) onError?.(failure);
    });
  });
  try {
    await ready;
  } catch (error) {
    open = false;
    await watcher.close();
    throw error;
  } finally {
    starting = false;
  }
  return {
    close: async () => {
      open = false;
      await watcher.close();
    },
  };
}
