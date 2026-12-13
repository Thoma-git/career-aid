// NodePlatform (spec §3, decision 0029): the Platform that core, ai and render use in the main
// process. This part covers the clock, randomness and data-folder files; later steps add the lock,
// watcher, keychain, HTTP and the Typst CLI.
import { randomBytes } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';

import {
  type DataFolder,
  type DirEntry,
  type EntryKind,
  FileError,
  type Platform,
  dataPathSegments,
  newId,
} from '@career-aid/core';

import { codeOf, writeFileAtomic } from './atomic-write';

export function createNodePlatform(): Platform {
  const platform: Platform = {
    now: () => new Date(),
    randomBytes: (length) => new Uint8Array(randomBytes(length)),
    folder: (root) => new NodeDataFolder(root, platform),
  };
  return platform;
}

/** The temp file a write goes through: `<file>.tmp-<ulid>` in the same folder (spec §4). */
export function tempPathFor(target: string, platform: Pick<Platform, 'now' | 'randomBytes'>) {
  return `${target}.tmp-${newId(platform)}`;
}

const utf8 = new TextDecoder('utf-8', { fatal: true });

class NodeDataFolder implements DataFolder {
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
    return entries
      .map((e): DirEntry => ({
        name: e.name,
        kind: e.isFile() ? 'file' : e.isDirectory() ? 'directory' : 'other',
      }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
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

  /**
   * Check a data-folder path and return it as an absolute path. Its real location (symlinks
   * resolved, as far as it exists) must be inside the folder's real location.
   */
  private async resolve(path: string, allowRoot: boolean): Promise<string> {
    const abs = join(this.root, ...dataPathSegments(path, { allowRoot }));
    const realRoot = await fs(path, () => realpath(this.root));
    const real = await deepestRealPath(abs, this.root, path);
    if (!isInside(realRoot, real)) throw new FileError('outside-folder', path);
    return abs;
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
      const code = codeOf(error);
      if (code !== 'ENOENT' && code !== 'ENOTDIR')
        throw new FileError('io', path, { cause: error });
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
    const s = await lstat(abs);
    return s.isFile() ? 'file' : s.isDirectory() ? 'directory' : 'other';
  } catch (error) {
    const code = codeOf(error);
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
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

function toFileError(path: string, error: unknown): FileError {
  if (error instanceof FileError) return error;
  const code = codeOf(error);
  return new FileError(
    code === 'ENOENT'
      ? 'not-found'
      : code === 'ENOTDIR'
        ? 'not-a-directory'
        : code === 'EISDIR'
          ? 'not-a-file'
          : 'io',
    path,
    { cause: error },
  );
}
