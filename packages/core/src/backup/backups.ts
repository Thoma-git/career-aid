// Zip backups of a data folder (spec §4 "Backups", decision 0032). A backup is one zip in
// `.backups/` holding every file of the folder except the app's own bookkeeping. A daily zip is
// made on open and after a save, and before every migration and restore; retention prunes the
// old ones. Restore writes files back from a zip and never deletes a file.
import { type Zippable, unzipSync, zipSync } from 'fflate';

import {
  BACKUPS_DIR,
  type DataFolder,
  FileError,
  isNoPlainFile,
  isTempFile,
  type Platform,
  dataPathSegments,
  mkdirParent,
} from '../platform/platform';
import { GIT_DIR } from '../platform/git';
import { createSerial } from '../platform/serial';
import {
  type BackupInfo,
  type BackupReason,
  backupName,
  newestFirst,
  parseBackupName,
  utcDay,
} from './names';
import { DEFAULT_RETENTION, type RetentionPolicy, backupsToKeep } from './retention';

/**
 * Top-level entries a backup leaves out: the lock, history, backups and quarantine. Compared
 * without case, since Windows and macOS file systems ignore it: `.LOCK` there is the lock.
 */
const EXCLUDED_TOP = new Set(['.lock', GIT_DIR, BACKUPS_DIR, '.quarantine']);
/** An atomic write's temp file (decision 0029). */
/** Formats that are compressed already: stored as they are, which is faster and no bigger. */
const STORED = /\.(?:pdf|jpe?g|png|gif|webp|zip|docx|xlsx|pptx|odt|gz)$/i;

/** Whether a data-folder path belongs in a backup. */
export function isBackedUp(path: string): boolean {
  const segments = path.split('/');
  return !EXCLUDED_TOP.has((segments[0] ?? '').toLowerCase()) && !segments.some(isTempFile);
}

/**
 * Whether a restore may write this path: a valid data-folder path that backups and history
 * hold, so never `../x`, `.lock` or `.backups/…`.
 */
export function isRestorablePath(path: string): boolean {
  try {
    dataPathSegments(path);
  } catch {
    return false;
  }
  return isBackedUp(path);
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
  /** What retention removed afterwards. */
  pruned: PruneResult;
}

export interface PruneResult {
  /** Backups removed. */
  removed: string[];
  /**
   * Backups retention would remove but that couldn't be (another program has the zip open, as
   * Windows antivirus may). They stay and are tried again after the next backup.
   */
  failed: string[];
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
  /** Remove the backups retention doesn't keep. */
  prune(): Promise<PruneResult>;
  /**
   * One file's bytes as a backup holds them, or null if it doesn't hold that path (or no backup
   * can). Writes nothing: for checking a backup before restoring from it. Fails like
   * `restoreFile` for a backup that is missing or that a restore would refuse.
   */
  readFile(backup: string, path: string): Promise<Uint8Array | null>;
  /** Write one file back from a backup, after a `before-restore` backup. */
  restoreFile(backup: string, path: string): Promise<FileRestore>;
  /** Write every file back from a backup, after a `before-restore` backup. */
  restoreFolder(backup: string): Promise<FolderRestore>;
}

/**
 * Backups of `folder`. Pass the folder the lock returned (decision 0030): in read-only mode every
 * backup and restore fails with the `FileError` `read-only` before anything changes. Operations
 * run one at a time, so two backups can't pick the same name.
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

  const serial = createSerial();

  /**
   * `spare`: backups to keep whatever retention says: the one just made (the clock may have been
   * set back, so it isn't always the newest) and the one being restored from.
   */
  async function prune(spare: readonly string[] = [], known?: BackupInfo[]): Promise<PruneResult> {
    const all = known ?? (await list());
    const keep = backupsToKeep(all, policy);
    for (const name of spare) keep.add(name);
    const result: PruneResult = { removed: [], failed: [] };
    for (const b of all) {
      if (keep.has(b.name)) continue;
      try {
        if (await folder.removeBackup(`${BACKUPS_DIR}/${b.name}`)) result.removed.push(b.name);
      } catch (error) {
        // An old zip that can't go is no reason to fail the backup that was just written.
        if (!(error instanceof FileError)) throw error;
        result.failed.push(b.name);
      }
    }
    return result;
  }

  async function backupNow(reason: BackupReason, restoringFrom?: string): Promise<BackupResult> {
    // A symlink or file in its place: zips would go where list() and prune() never look.
    const kind = await folder.kindOf(BACKUPS_DIR);
    if (kind !== null && kind !== 'directory') throw new FileError('not-a-directory', BACKUPS_DIR);
    const { files, skipped } = await collect(folder);
    const at = platform.now();
    // Reads go in parallel; the zip holds every file in memory either way.
    const contents = await Promise.all(
      files.map((path) =>
        folder.readBytes(path).catch((error: unknown) => {
          if (!isNoPlainFile(error)) throw error;
          return null;
        }),
      ),
    );
    const entries: Zippable = {};
    const read: string[] = [];
    files.forEach((path, i) => {
      const bytes = contents[i];
      if (!bytes) {
        skipped.push(path);
        return;
      }
      entries[path] = [bytes, { level: STORED.test(path) ? 0 : 6, mtime: at }];
      read.push(path);
    });
    const zip = zipSync(entries);

    const existing = await list();
    const taken = new Set(existing.map((b) => b.name));
    let n = 1;
    while (taken.has(backupName(at, reason, n))) n++;
    const name = backupName(at, reason, n);
    await folder.mkdir(BACKUPS_DIR);
    await folder.writeAtomicBytes(`${BACKUPS_DIR}/${name}`, zip);
    // The name keeps whole seconds.
    const backup = { name, at: new Date(Math.floor(at.getTime() / 1000) * 1000), reason, n };
    const spare = restoringFrom === undefined ? [name] : [name, restoringFrom];
    const pruned = await prune(spare, [backup, ...existing]);
    return { backup, files: read, skipped: skipped.sort(), pruned };
  }

  /** The zip's bytes, or `not-found`. */
  async function zipBytes(name: string): Promise<Uint8Array> {
    const path = `${BACKUPS_DIR}/${name}`;
    if (parseBackupName(name) === null) throw new BackupError('not-found', path);
    try {
      return await folder.readBytes(path);
    } catch (error) {
      if (error instanceof FileError && ['not-found', 'not-a-file'].includes(error.code)) {
        throw new BackupError('not-found', path, { cause: error });
      }
      throw error;
    }
  }

  /** The files of a backup, checked before anything is written. */
  async function open(name: string): Promise<Map<string, Uint8Array>> {
    const path = `${BACKUPS_DIR}/${name}`;
    const bytes = await zipBytes(name);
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
      if (!isRestorablePath(entry)) throw new BackupError('invalid-backup', path);
      files.set(entry, content);
    }
    return files;
  }

  async function writeBack(path: string, bytes: Uint8Array): Promise<void> {
    await mkdirParent(folder, path);
    await folder.writeAtomicBytes(path, bytes);
  }

  return {
    list,
    backupNow: (reason) => serial(() => backupNow(reason)),
    prune: () => serial(() => prune()),

    ensureDaily: () =>
      serial(async () => {
        const today = utcDay(platform.now());
        const all = await list();
        if (all.some((b) => b.reason === 'daily' && utcDay(b.at) === today)) return null;
        return backupNow('daily');
      }),

    async readFile(backup, path) {
      if (!isRestorablePath(path)) return null;
      const zip = `${BACKUPS_DIR}/${backup}`;
      const bytes = await zipBytes(backup);
      const refused: string[] = [];
      let entries: Record<string, Uint8Array>;
      try {
        // Only the one entry is inflated; every name is checked, as a restore checks them.
        entries = unzipSync(bytes, {
          filter: ({ name }) => {
            if (!name.endsWith('/') && !isRestorablePath(name)) refused.push(name);
            return name === path;
          },
        });
      } catch (cause) {
        throw new BackupError('invalid-backup', zip, { cause });
      }
      if (refused.length > 0) throw new BackupError('invalid-backup', zip);
      return entries[path] ?? null;
    },

    restoreFile: (backup, path) =>
      serial(async () => {
        const files = await open(backup);
        const bytes = files.get(path);
        if (!bytes) throw new BackupError('not-in-backup', path);
        const before = await backupNow('before-restore', backup);
        await writeBack(path, bytes);
        return { before, path };
      }),

    restoreFolder: (backup) =>
      serial(async () => {
        const files = await open(backup);
        const before = await backupNow('before-restore', backup);
        const restored = [...files.keys()].sort();
        for (const path of restored) {
          const bytes = files.get(path);
          if (bytes) await writeBack(path, bytes);
        }
        const notInBackup = before.files.filter((path) => !files.has(path));
        return { before, restored, notInBackup };
      }),
  };
}

/** Every file a backup holds, sorted; entries whose names aren't valid data-folder paths are skipped. */
async function collect(folder: DataFolder): Promise<{ files: string[]; skipped: string[] }> {
  const files: string[] = [];
  const skipped: string[] = [];
  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await folder.list(dir);
    } catch (error) {
      if (dir === '' || !isNoPlainFile(error)) throw error;
      skipped.push(dir);
      return;
    }
    for (const entry of entries) {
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
