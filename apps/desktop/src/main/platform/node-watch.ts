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

/** A data-folder path, or null for one core would refuse (a Windows device name, say). */
function dataPath(path: string): string | null {
  try {
    dataPathSegments(path);
    return path;
  } catch {
    return null;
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
    const rel = slashes(path);
    // The watched folder itself is "" (or "." on some backends): only its removal is reported.
    if (type === 'remove-dir' && (rel === '' || rel === '.')) {
      if (open) listener({ type, path: '' });
      return;
    }
    if (open && type && dataPath(rel) !== null) listener({ type, path: rel });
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
