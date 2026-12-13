// The Platform interface (spec §3, decision 0029): the only way core, ai and render reach the
// outside world. It grows step by step; this is the M1.3 part (clock, randomness, data-folder files).

import { RelativePath } from '../schema/shared';
import { encodeUlid } from './ulid';

export interface Platform {
  /** The current time. */
  now(): Date;
  /** Cryptographically strong random bytes (seeded and repeatable in InMemoryPlatform). */
  randomBytes(length: number): Uint8Array;
  /** File access confined to one data folder, given as an absolute path. */
  folder(root: string): DataFolder;
}

export type EntryKind = 'file' | 'directory' | 'other';

export interface DirEntry {
  name: string;
  /** "other" covers symlinks, sockets and anything else that is neither a plain file nor a folder. */
  kind: EntryKind;
}

/** Sorts entries by name, by UTF-16 code unit (the same on every OS and locale). */
export const byName = (a: DirEntry, b: DirEntry): number =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

/**
 * Files inside one data folder. Every path is relative, with forward slashes ({@link RelativePath});
 * "" names the folder itself where a directory is expected. A path that would leave the folder,
 * also through a symlink, fails with `outside-folder`. Text is UTF-8.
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
  /** The entries of a folder, sorted by name. */
  list(dir: string): Promise<DirEntry[]>;
  /** What is at a path, or null if nothing is. */
  kindOf(path: string): Promise<EntryKind | null>;
  /** Create a folder and any missing parents; an existing folder is fine. */
  mkdir(dir: string): Promise<void>;
}

export type FileErrorCode =
  | 'invalid-path'
  | 'outside-folder'
  | 'not-found'
  | 'not-a-file'
  | 'not-a-directory'
  /** The file's bytes are not valid UTF-8 (spec §4: all text files are UTF-8). */
  | 'not-utf8'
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

/** A new ULID from the platform's clock and randomness. */
export function newId(platform: Pick<Platform, 'now' | 'randomBytes'>): string {
  return encodeUlid(platform.now().getTime(), platform.randomBytes(10));
}
