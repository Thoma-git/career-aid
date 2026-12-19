// The Platform interface (spec §3, decision 0029): the only way core, ai and render reach the
// outside world. It grows step by step: clock, randomness and data-folder files (M1.3), and what
// the data-folder lock needs (M1.4, decision 0030), and where a new data folder may go (M1.5,
// decision 0031), and binary files and pruning of zip backups (M1.6a, decision 0032), and git
// and a timer for version history (M1.6b, decision 0033), and file hashes (M1.9b, decision 0037),
// and a watch on the folder (M1.10, decision 0038), and the app's config folder and sync-folder
// detection (M1.11, decision 0039).

import type { SyncService } from '../app-config/sync';
import { RelativePath } from '../schema/shared';
import type { GitRepo } from './git';
import { encodeUlid } from './ulid';

export interface Platform {
  /** The current time. */
  now(): Date;
  /** Cryptographically strong random bytes (seeded and repeatable in InMemoryPlatform). */
  randomBytes(length: number): Uint8Array;
  /** File access confined to one data folder, given as an absolute path. */
  folder(root: string): DataFolder;
  /** This process: what the data-folder lock records about its holder. */
  process(): ProcessInfo;
  /** Whether a process with this pid runs on this computer. */
  isProcessAlive(pid: number): boolean;
  /** An absolute path with one more segment, in this OS's spelling. */
  joinPath(base: string, name: string): string;
  /** Where an absolute path lies, symlinks resolved; the path need not exist yet. */
  inspectLocation(path: string): Promise<FolderLocation>;
  /**
   * Run `fn` once after `ms` milliseconds; the returned function cancels it. A pending timer
   * doesn't keep the app from quitting.
   */
  setTimer(ms: number, fn: () => void): () => void;
  /**
   * The app's own config folder, an absolute path in the OS's app-config location, never inside a
   * data folder (spec §4 "First run", decision 0039). It may not exist yet.
   */
  appConfigDir(): string;
}

export interface FolderLocation {
  /** Inside the app's install folder or, in development, its source tree. */
  insideApp: boolean;
  /** Inside a git repository that has a remote, so its files could be pushed somewhere. */
  gitRemote: boolean;
  /** The sync service whose folder holds it (spec §4 "Sync clients"), or null. */
  sync: SyncService | null;
}

export interface ProcessInfo {
  pid: number;
  hostname: string;
  /** When this process started. */
  startedAt: Date;
}

export type EntryKind = 'file' | 'directory' | 'other';

export interface DirEntry {
  name: string;
  /** "other" covers symlinks, sockets and anything else that is neither a plain file nor a folder. */
  kind: EntryKind;
}

/** Orders strings by UTF-16 code unit: the same on every OS and locale. */
export const compareCodeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Sorts entries by name, by UTF-16 code unit (the same on every OS and locale). */
export const byName = (a: DirEntry, b: DirEntry): number => compareCodeUnits(a.name, b.name);

/**
 * Files inside one data folder. Every path is relative, with forward slashes ({@link RelativePath});
 * "" names the folder itself where a directory is expected. A path that would leave the folder,
 * also through a symlink, fails with `outside-folder`. Text is UTF-8; bytes are read and written
 * as they are (photos, PDFs, zip backups).
 */
export interface DataFolder {
  readonly root: string;
  /** Read a whole text file. */
  readText(path: string): Promise<string>;
  /**
   * Replace or create a file atomically: readers see the old content or the new one, never a mix,
   * also after a crash (spec §4 "Writing safely"). The parent folder must exist.
   */
  writeAtomic(path: string, text: string): Promise<void>;
  /** Read a whole file as bytes. */
  readBytes(path: string): Promise<Uint8Array>;
  /** {@link writeAtomic} for bytes. */
  writeAtomicBytes(path: string, bytes: Uint8Array): Promise<void>;
  /**
   * A file's SHA-256 as lowercase hex, read in chunks so a large PDF needn't fit in memory
   * (snapshot hashes, spec §9; decision 0037). Fails like {@link readBytes}, and with `not-a-file`
   * for anything but a plain file: a link or a named pipe.
   */
  sha256(path: string): Promise<string>;
  /** The entries of a folder, sorted by name. */
  list(dir: string): Promise<DirEntry[]>;
  /** What is at a path, or null if nothing is. */
  kindOf(path: string): Promise<EntryKind | null>;
  /** Create a folder and any missing parents; an existing folder is fine. */
  mkdir(dir: string): Promise<void>;
  /**
   * Create a file that must not exist yet, in one step: if anything is at the path, this fails
   * with `exists` and changes nothing. Used for the lock (decision 0030).
   */
  createExclusive(path: string, text: string): Promise<void>;
  /**
   * Delete a file only if its text is still `expected`; true if it was deleted, false if it was
   * missing or different. Only the lock uses it (decision 0030).
   */
  removeIfUnchanged(path: string, expected: string): Promise<boolean>;
  /**
   * Delete a zip backup, `.backups/<name>.zip`; true if it was deleted, false if it was missing.
   * Any other path fails with `invalid-path`: user files are never deleted (decision 0032).
   */
  removeBackup(path: string): Promise<boolean>;
  /**
   * Move a data file that failed validation to `dest` in `.quarantine/<run>/…`, creating the folders
   * on the way (spec §4 step 4, decision 0036). Fails with `exists` if anything is at `dest`, and
   * with `invalid-path` for a source inside `.quarantine/` or any other destination: user files
   * are moved aside, never deleted.
   */
  moveToQuarantine(path: string, dest: string): Promise<void>;
  /** The folder's git repository, `.git/` at its root (decision 0033). */
  git(): GitRepo;
  /**
   * Watch the folder for changes by anyone, this process included (spec §4 "Watcher", decision
   * 0038). Paths {@link isWatchIgnored} skips are never reported. Resolves once the watch is
   * running; the folder must exist. Events come in the order the platform sees them, and one change
   * may be reported more than once.
   */
  watch(
    listener: (event: WatchEvent) => void,
    onError?: (error: FileError) => void,
  ): Promise<Watch>;
}

/**
 * A change in a watched folder. `change`: a file was created or replaced. `remove`: a file is gone.
 * `remove-dir`: a folder is gone, `""` for the watched folder itself; the files in it may or may
 * not be reported one by one.
 */
export interface WatchEvent {
  type: 'change' | 'remove' | 'remove-dir';
  path: string;
}

export interface Watch {
  /** Stop watching; no event arrives after this resolves. */
  close(): Promise<void>;
}

/** Where zip backups live (spec §4 "Backups"). */
export const BACKUPS_DIR = '.backups';

/** Where files that failed validation are moved (spec §4 "Validation on open"). */
export const QUARANTINE_DIR = '.quarantine';

/** Folders a watch never looks into (spec §4 "Watcher"). */
const UNWATCHED_DIRS: ReadonlySet<string> = new Set(['.git', BACKUPS_DIR, QUARANTINE_DIR]);
/** Whether a file name or path ends like an atomic write's temp file, `<file>.tmp-<ulid>` (decision 0029). */
export const isTempFile = (path: string): boolean => /\.tmp-[0-9A-HJKMNP-TV-Z]{26}$/.test(path);

/** SHA-256 of bytes as lowercase hex, the form `DataFolder.sha256` returns. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Whether a watch skips a data-folder path: anything in `.git/`, `.backups/` or `.quarantine/`
 * at the top, and atomic-write temp files anywhere. `.lock` is reported: its removal matters.
 */
export function isWatchIgnored(path: string): boolean {
  const [first] = path.split('/');
  return (first !== undefined && UNWATCHED_DIRS.has(first)) || isTempFile(path);
}

/**
 * Check a quarantine move: the source is a data path outside `.quarantine/`, the destination lies
 * at least two folders deep inside it (`.quarantine/<run>/<file>`). Returns the folder to create.
 */
export function assertQuarantineMove(path: string, dest: string): string {
  const [first] = dataPathSegments(path);
  const segments = dataPathSegments(dest);
  if (first === QUARANTINE_DIR || segments.length < 3 || segments[0] !== QUARANTINE_DIR) {
    throw new FileError('invalid-path', dest);
  }
  return segments.slice(0, -1).join('/');
}

/** Check that a path names a zip directly in `.backups/`, the only thing `removeBackup` deletes. */
export function assertBackupPath(path: string): void {
  const segments = dataPathSegments(path);
  const [dir, name] = segments;
  if (segments.length !== 2 || dir !== BACKUPS_DIR || !name || !/^[^.].*\.zip$/.test(name)) {
    throw new FileError('invalid-path', path);
  }
}

export type FileErrorCode =
  | 'invalid-path'
  | 'outside-folder'
  | 'not-found'
  | 'not-a-file'
  | 'not-a-directory'
  /** The file's bytes are not valid UTF-8 (spec §4: all text files are UTF-8). */
  | 'not-utf8'
  /** createExclusive found something at the path. */
  | 'exists'
  /** A write to a folder opened read-only, or after its lock was released (decision 0030). */
  | 'read-only'
  | 'io';

/** A failed file operation. `path` is the data-folder-relative path; messages hold no file content. */
export class FileError extends Error {
  override readonly name = 'FileError';

  constructor(
    readonly code: FileErrorCode,
    readonly path: string,
    options?: { cause?: unknown },
  ) {
    super(`${code}: ${path}`, options);
  }
}

// Windows drops a trailing dot or space and sends these names, with any extension, to a device.
const WINDOWS_ALIAS = /(?:[. ]$)|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;

/**
 * Check a data-folder path and return its segments. Refuses absolute paths, "." and "..", empty
 * segments, backslashes, colons (drive letters, alternate data streams), control characters, and
 * names Windows would change (trailing dot or space, device names such as CON or nul.txt), so a
 * path means the same file on every OS. With `allowRoot`, "" stands for the folder itself.
 */
export function dataPathSegments(path: string, { allowRoot = false } = {}): string[] {
  if (path === '' && allowRoot) return [];
  const segments = path.split('/');
  if (!RelativePath.safeParse(path).success || segments.some((s) => WINDOWS_ALIAS.test(s))) {
    throw new FileError('invalid-path', path);
  }
  return segments;
}

/**
 * The error says no plain file inside the folder is at the path: nothing, a folder, or a link
 * (one leading out of the folder included). Anything else, such as a disk error, is real.
 */
export function isNoPlainFile(error: unknown): boolean {
  return (
    error instanceof FileError &&
    ['not-found', 'not-a-file', 'not-a-directory', 'outside-folder'].includes(error.code)
  );
}

/** A file's text, or null if nothing is at the path. */
export async function readTextIfExists(folder: DataFolder, path: string): Promise<string | null> {
  try {
    return await folder.readText(path);
  } catch (error) {
    if (error instanceof FileError && error.code === 'not-found') return null;
    throw error;
  }
}

/** Create the folder a file goes in, with any missing parents. */
export async function mkdirParent(folder: DataFolder, path: string): Promise<void> {
  if (path.includes('/')) await folder.mkdir(path.slice(0, path.lastIndexOf('/')));
}

/**
 * A DataFolder that forwards every method to `folder`, except those in `overrides`. Methods sit on
 * class prototypes, so a spread would drop them.
 */
export function wrapFolder(folder: DataFolder, overrides: Partial<DataFolder> = {}): DataFolder {
  return {
    root: folder.root,
    readText: (path) => folder.readText(path),
    writeAtomic: (path, text) => folder.writeAtomic(path, text),
    readBytes: (path) => folder.readBytes(path),
    writeAtomicBytes: (path, bytes) => folder.writeAtomicBytes(path, bytes),
    sha256: (path) => folder.sha256(path),
    list: (dir) => folder.list(dir),
    kindOf: (path) => folder.kindOf(path),
    mkdir: (dir) => folder.mkdir(dir),
    createExclusive: (path, text) => folder.createExclusive(path, text),
    removeIfUnchanged: (path, expected) => folder.removeIfUnchanged(path, expected),
    removeBackup: (path) => folder.removeBackup(path),
    moveToQuarantine: (path, dest) => folder.moveToQuarantine(path, dest),
    git: () => folder.git(),
    watch: (listener, onError) => folder.watch(listener, onError),
    ...overrides,
  };
}

/** A new ULID from the platform's clock and randomness. */
export function newId(platform: Pick<Platform, 'now' | 'randomBytes'>): string {
  return encodeUlid(platform.now().getTime(), platform.randomBytes(10));
}
