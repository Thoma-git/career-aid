// NodePlatform (spec §3, decision 0029): the Platform that core, ai and render use in the main
// process. This part covers the clock, randomness, data-folder files and what the lock needs
// (decision 0030); later steps add the watcher, keychain, HTTP and the Typst CLI.
import { randomBytes } from 'node:crypto';
import { lstat, mkdir, open, readFile, readdir, realpath, stat, unlink } from 'node:fs/promises';
import { hostname } from 'node:os';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';

import {
  type DataFolder,
  type DirEntry,
  type EntryKind,
  FileError,
  type FileErrorCode,
  type Platform,
  byName,
  dataPathSegments,
  newId,
} from '@career-aid/core';

import { codeOf } from '../error-tag';
import { writeFileAtomic } from './atomic-write';

export function createNodePlatform(): Platform {
  // performance.timeOrigin is when this process started, in ms since the epoch.
  const startedAt = new Date(Math.round(performance.timeOrigin));
  const platform: Platform = {
    now: () => new Date(),
    randomBytes: (length) => new Uint8Array(randomBytes(length)),
    folder: (root) => new NodeDataFolder(root, platform),
    process: () => ({ pid: process.pid, hostname: hostname(), startedAt: new Date(startedAt) }),
    isProcessAlive,
  };
  return platform;
}

/**
 * Signal 0 checks that a process exists without touching it (also on Windows). EPERM means it
 * exists but belongs to another user. Pid 0 and below name process groups, never one process.
 */
export function isProcessAlive(pid: number, kill = process.kill.bind(process)): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    kill(pid, 0);
    return true;
  } catch (error) {
    return codeOf(error) === 'EPERM';
  }
}

/** The temp file a write goes through: `<file>.tmp-<ulid>` in the same folder (spec §4). */
export function tempPathFor(target: string, platform: Pick<Platform, 'now' | 'randomBytes'>) {
  return `${target}.tmp-${newId(platform)}`;
}

const utf8 = new TextDecoder('utf-8', { fatal: true });

class NodeDataFolder implements DataFolder {
  /** The folder's real location, worked out once on first use (again if that failed). */
  private realRoot: Promise<string> | undefined;

  constructor(
    readonly root: string,
    private readonly platform: Platform,
  ) {
    if (!isAbsolute(root)) throw new Error('A data folder needs an absolute path');
  }

  async readText(path: string): Promise<string> {
    const abs = await this.resolve(path, false);
    const bytes = await fs(path, () => readFile(abs));
    try {
      return utf8.decode(bytes);
    } catch (cause) {
      throw new FileError('not-utf8', path, { cause });
    }
  }

  async writeAtomic(path: string, text: string): Promise<void> {
    const abs = await this.resolve(path, false);
    const parent = await fs(path, () => stat(dirname(abs)));
    if (!parent.isDirectory()) throw new FileError('not-a-directory', path);
    if ((await kindAt(abs, path)) === 'directory') throw new FileError('not-a-file', path);
    await fs(path, () => writeFileAtomic(abs, tempPathFor(abs, this.platform), text));
  }

  async list(dir: string): Promise<DirEntry[]> {
    const abs = await this.resolve(dir, true);
    const entries = await fs(dir, () => readdir(abs, { withFileTypes: true }));
    return entries.map((e) => ({ name: e.name, kind: kindFrom(e) })).sort(byName);
  }

  async kindOf(path: string): Promise<EntryKind | null> {
    return kindAt(await this.resolve(path, true), path);
  }

  async mkdir(dir: string): Promise<void> {
    const abs = await this.resolve(dir, true);
    try {
      await mkdir(abs, { recursive: true });
    } catch (error) {
      // A file in the way: EEXIST for the last segment, ENOTDIR for one in the middle.
      if (codeOf(error) === 'EEXIST') throw new FileError('not-a-directory', dir, { cause: error });
      throw toFileError(dir, error);
    }
  }

  async createExclusive(path: string, text: string): Promise<void> {
    const abs = await this.resolve(path, false);
    let handle;
    try {
      // `wx` fails with EEXIST if anything is there, a symlink included.
      handle = await open(abs, 'wx');
    } catch (error) {
      if (codeOf(error) === 'EEXIST') throw new FileError('exists', path, { cause: error });
      throw toFileError(path, error);
    }
    try {
      await handle.writeFile(text, 'utf8');
      await handle.sync();
    } catch (error) {
      // The file is ours and half-written (a full disk): take it away again.
      await handle.close().catch(() => undefined);
      await unlink(abs).catch(() => undefined);
      throw toFileError(path, error);
    }
    await fs(path, () => handle.close());
  }

  async removeIfUnchanged(path: string, expected: string): Promise<boolean> {
    let current: string;
    try {
      current = await this.readText(path);
    } catch (error) {
      if (error instanceof FileError && error.code === 'not-found') return false;
      throw error;
    }
    if (current !== expected) return false;
    try {
      await unlink(join(this.root, ...dataPathSegments(path)));
      return true;
    } catch (error) {
      if (isMissing(error)) return false;
      throw toFileError(path, error);
    }
  }

  /**
   * Check a data-folder path and return it as an absolute path. Its real location (symlinks
   * resolved, as far as it exists) must be inside the folder's real location.
   */
  private async resolve(path: string, allowRoot: boolean): Promise<string> {
    const abs = join(this.root, ...dataPathSegments(path, { allowRoot }));
    const [realRoot, real] = await Promise.all([
      fs(path, () => this.resolveRoot()),
      deepestRealPath(abs, this.root, path),
    ]);
    if (!isInside(realRoot, real)) throw new FileError('outside-folder', path);
    return abs;
  }

  private resolveRoot(): Promise<string> {
    if (!this.realRoot) {
      const pending = realpath(this.root);
      // A folder that doesn't exist yet may exist on the next call: don't keep the failure.
      pending.catch(() => {
        if (this.realRoot === pending) this.realRoot = undefined;
      });
      this.realRoot = pending;
    }
    return this.realRoot;
  }
}

/**
 * The real path of `abs` or, if it doesn't exist, of its nearest existing ancestor (the folder
 * itself at worst). Any other failure (a symlink loop, no permission) is an error:
 * a path whose real location is unknown is never let through.
 */
async function deepestRealPath(abs: string, stop: string, path: string): Promise<string> {
  for (let p = abs; ; p = dirname(p)) {
    try {
      return await realpath(p);
    } catch (error) {
      if (!isMissing(error)) throw new FileError('io', path, { cause: error });
      if (p === stop) throw new FileError('not-found', path, { cause: error });
    }
  }
}

function isInside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

async function kindAt(abs: string, path: string): Promise<EntryKind | null> {
  try {
    return kindFrom(await lstat(abs));
  } catch (error) {
    if (isMissing(error)) return null;
    throw toFileError(path, error);
  }
}

async function fs<T>(path: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw toFileError(path, error);
  }
}

const kindFrom = (s: { isFile(): boolean; isDirectory(): boolean }): EntryKind =>
  s.isFile() ? 'file' : s.isDirectory() ? 'directory' : 'other';

/** Nothing there: the path, or a folder on the way to it, doesn't exist or is a file. */
const isMissing = (error: unknown) => {
  const code = codeOf(error);
  return code === 'ENOENT' || code === 'ENOTDIR';
};

const FILE_ERROR_CODES: Partial<Record<string, FileErrorCode>> = {
  ENOENT: 'not-found',
  ENOTDIR: 'not-a-directory',
  EISDIR: 'not-a-file',
};

function toFileError(path: string, error: unknown): FileError {
  if (error instanceof FileError) return error;
  return new FileError(FILE_ERROR_CODES[codeOf(error) ?? ''] ?? 'io', path, { cause: error });
}
