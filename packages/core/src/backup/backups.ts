// Zip backups of a data folder (spec §4 "Backups", decision 0032). A backup is one zip in
// `.backups/` holding every file of the folder except the app's own bookkeeping. A daily zip is
// made on open and after a save, and before every migration and restore; retention prunes the
// old ones. Restore writes files back from a zip and never deletes a file.
import { type Zippable, unzipSync, zipSync } from 'fflate';

import {
  BACKUPS_DIR,
  type DataFolder,
  FileError,
  type Platform,
  dataPathSegments,
} from '../platform/platform';
import {
  type BackupInfo,
  type BackupReason,
  backupName,
  newestFirst,
  parseBackupName,
  utcDay,
} from './names';
import { DEFAULT_RETENTION, type RetentionPolicy, backupsToKeep } from './retention';

/** Top-level entries a backup leaves out: the lock, history, backups and quarantine. */
const EXCLUDED_TOP = new Set(['.lock', '.git', BACKUPS_DIR, '.quarantine']);
/** An atomic write's temp file (decision 0029). */
const TEMP_FILE = /\.tmp-[0-9A-HJKMNP-TV-Z]{26}$/;
/** Formats that are compressed already: stored as they are, which is faster and no bigger. */
const STORED = /\.(?:pdf|jpe?g|png|gif|webp|zip|docx|xlsx|pptx|odt|gz|mhtml)$/i;

/** Whether a data-folder path belongs in a backup. */
export function isBackedUp(path: string): boolean {
  const segments = path.split('/');
  return !EXCLUDED_TOP.has(segments[0] ?? '') && !segments.some((s) => TEMP_FILE.test(s));
}

export type BackupErrorCode =
  /** No backup of that name in `.backups/`. */
  | 'not-found'
  /** The zip can't be read, or holds a path that a backup can't (outside the folder, excluded). */
  | 'invalid-backup'
  /** The backup doesn't hold the file asked for. */
  | 'not-in-backup';

/** A restore that couldn't start. `path` is the backup's or the file's; nothing was changed. */
export class BackupError extends Error {
  override readonly name = 'BackupError';

  constructor(
    readonly code: BackupErrorCode,
    readonly path: string,
    options?: { cause?: unknown },
  ) {
    super(`${code}: ${path}`, options);
  }
}

export interface BackupResult {
  backup: BackupInfo;
  /** The files in it, sorted. */
  files: string[];
  /**
   * Files left out because they couldn't be read as data-folder paths (a name Windows would
   * change, a file that vanished while the backup ran). Paths only, never content.
   */
  skipped: string[];
  /** Backups removed by retention afterwards. */
  pruned: string[];
}

export interface FolderRestore {
  /** The backup of the current state, made before anything was written. */
  before: BackupResult;
  /** The files written back from the backup, sorted. */
  restored: string[];
  /** Files there now that the backup doesn't hold: left in place, for the user to decide. */
  notInBackup: string[];
}

export interface FileRestore {
  before: BackupResult;
  path: string;
}

export interface Backups {
  /** The backups in `.backups/`, newest first; other files there are ignored. */
  list(): Promise<BackupInfo[]>;
  /** Make a backup now, then prune. Migrations and restores call it first. */
  backupNow(reason: BackupReason): Promise<BackupResult>;
  /** Make the daily backup if today (UTC) has none yet; null if it has. On open and after saves. */
  ensureDaily(): Promise<BackupResult | null>;
  /** Remove the backups retention doesn't keep; returns their names. */
  prune(): Promise<string[]>;
  /** Write one file back from a backup, after a `before-restore` backup. */
  restoreFile(backup: string, path: string): Promise<FileRestore>;
  /** Write every file back from a backup, after a `before-restore` backup. */
  restoreFolder(backup: string): Promise<FolderRestore>;
}

/**
 * Backups of `folder`. Pass the folder the lock returned (decision 0030): in read-only mode every
 * backup and restore fails with the `FileError` `read-only` before anything changes.
 */
export function createBackups(
  platform: Pick<Platform, 'now'>,
  folder: DataFolder,
  policy: RetentionPolicy = DEFAULT_RETENTION,
): Backups {
  async function list(): Promise<BackupInfo[]> {
    if ((await folder.kindOf(BACKUPS_DIR)) !== 'directory') return [];
    return (await folder.list(BACKUPS_DIR))
      .filter((entry) => entry.kind === 'file')
      .flatMap((entry) => parseBackupName(entry.name) ?? [])
      .sort(newestFirst);
  }

  /** `spare`: a backup being restored from, which its own pre-restore zip mustn't push out. */
  async function prune(spare?: string): Promise<string[]> {
    const all = await list();
    const keep = backupsToKeep(all, policy);
    if (spare !== undefined) keep.add(spare);
    const removed: string[] = [];
    for (const b of all) {
      if (keep.has(b.name)) continue;
      if (await folder.removeBackup(`${BACKUPS_DIR}/${b.name}`)) removed.push(b.name);
    }
    return removed;
  }

  async function backupNow(reason: BackupReason, spare?: string): Promise<BackupResult> {
    const { files, skipped } = await collect(folder);
    const at = platform.now();
    const entries: Zippable = {};
    const read: string[] = [];
    for (const path of files) {
      let bytes: Uint8Array;
      try {
        bytes = await folder.readBytes(path);
      } catch (error) {
        // Deleted or replaced by a folder since the listing: there is nothing to back up.
        if (error instanceof FileError && ['not-found', 'not-a-file'].includes(error.code)) {
          skipped.push(path);
          continue;
        }
        throw error;
      }
      entries[path] = [bytes, { level: STORED.test(path) ? 0 : 6, mtime: at }];
      read.push(path);
    }
    const zip = zipSync(entries);

    await folder.mkdir(BACKUPS_DIR);
    const taken = new Set((await folder.list(BACKUPS_DIR)).map((e) => e.name));
    let n = 1;
    while (taken.has(backupName(at, reason, n))) n++;
    const name = backupName(at, reason, n);
    await folder.writeAtomicBytes(`${BACKUPS_DIR}/${name}`, zip);
    // The name keeps whole seconds.
    const backup = { name, at: new Date(Math.floor(at.getTime() / 1000) * 1000), reason, n };
    return { backup, files: read, skipped: skipped.sort(), pruned: await prune(spare) };
  }

  /** The files of a backup, checked before anything is written. */
  async function open(name: string): Promise<Map<string, Uint8Array>> {
    const path = `${BACKUPS_DIR}/${name}`;
    if (parseBackupName(name) === null) throw new BackupError('not-found', path);
    let bytes: Uint8Array;
    try {
      bytes = await folder.readBytes(path);
    } catch (error) {
      if (error instanceof FileError && ['not-found', 'not-a-file'].includes(error.code)) {
        throw new BackupError('not-found', path, { cause: error });
      }
      throw error;
    }
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(bytes);
    } catch (cause) {
      throw new BackupError('invalid-backup', path, { cause });
    }
    const files = new Map<string, Uint8Array>();
    for (const [entry, content] of Object.entries(entries)) {
      // A folder entry (another zip tool may add them) holds nothing to restore.
      if (entry.endsWith('/')) continue;
      try {
        dataPathSegments(entry);
      } catch (cause) {
        throw new BackupError('invalid-backup', path, { cause });
      }
      if (!isBackedUp(entry)) throw new BackupError('invalid-backup', path);
      files.set(entry, content);
    }
    return files;
  }

  async function writeBack(path: string, bytes: Uint8Array): Promise<void> {
    if (path.includes('/')) await folder.mkdir(path.slice(0, path.lastIndexOf('/')));
    await folder.writeAtomicBytes(path, bytes);
  }

  return {
    list,
    backupNow: (reason) => backupNow(reason),
    prune: () => prune(),

    async ensureDaily() {
      const today = utcDay(platform.now());
      const all = await list();
      if (all.some((b) => b.reason === 'daily' && utcDay(b.at) === today)) return null;
      return backupNow('daily');
    },

    async restoreFile(backup, path) {
      const files = await open(backup);
      const bytes = files.get(path);
      if (!bytes) throw new BackupError('not-in-backup', path);
      const before = await backupNow('before-restore', backup);
      await writeBack(path, bytes);
      return { before, path };
    },

    async restoreFolder(backup) {
      const files = await open(backup);
      const before = await backupNow('before-restore', backup);
      const restored = [...files.keys()].sort();
      for (const [path, bytes] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
        await writeBack(path, bytes);
      }
      const notInBackup = before.files.filter((path) => !files.has(path));
      return { before, restored, notInBackup };
    },
  };
}

/** Every file a backup holds, sorted; entries whose names aren't valid data-folder paths are skipped. */
async function collect(folder: DataFolder): Promise<{ files: string[]; skipped: string[] }> {
  const files: string[] = [];
  const skipped: string[] = [];
  async function walk(dir: string): Promise<void> {
    for (const entry of await folder.list(dir)) {
      const path = dir === '' ? entry.name : `${dir}/${entry.name}`;
      if (!isBackedUp(path)) continue;
      try {
        dataPathSegments(path);
      } catch {
        skipped.push(path);
        continue;
      }
      // Symlinks and other special files are left out (decision 0032).
      if (entry.kind === 'directory') await walk(path);
      else if (entry.kind === 'file') files.push(path);
    }
  }
  await walk('');
  return { files: files.sort(), skipped };
}
