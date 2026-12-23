// NodePlatform (spec §3, decision 0029): the Platform that core, ai and render use in the main
// process. This part covers the clock, randomness, data-folder files, what the lock needs
// (decision 0030) and where a new data folder may go (decision 0031); later steps add the watcher,
// keychain, HTTP and the Typst CLI. Binary files and the zip-backup delete are decision 0032; git
// and the timer for version history are decision 0033; file hashes are decision 0037; the watch
// is decision 0038; the app's config folder and sync-folder detection are decision 0039.
import { createHash, randomBytes } from 'node:crypto';
import { lstat, mkdir, open, readFile, readdir, realpath, stat, unlink } from 'node:fs/promises';
import { hostname } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

import {
  type DataFolder,
  type DirEntry,
  type EntryKind,
  FileError,
  type FileErrorCode,
  type FolderLocation,
  type GitRepo,
  type Platform,
  type Watch,
  type WatchEvent,
  assertBackupPath,
  assertQuarantineMove,
  byName,
  dataPathSegments,
  newId,
  readTextIfExists,
  syncServiceOf,
} from '@career-aid/core';

import { codeOf } from '../error-tag';
import { moveFile, writeFileAtomic } from './atomic-write';
import { type GitRunner, NodeGit, createGitRunner } from './node-git';
import { watchFolder } from './node-watch';

export interface NodePlatformOptions {
  /**
   * The app's install folder and, in development, its source tree (`appDirsFor`): no data folder
   * goes there. Required, so a forgotten value can't quietly allow them.
   */
  appDirs: readonly string[];
  /**
   * The app's config folder, Electron's `userData` (decision 0039). Required, so a forgotten value
   * can't send the config somewhere else.
   */
  appConfigDir: string;
  /** OneDrive folders with any name; default: from the Windows environment (`OneDrive*`). */
  oneDriveRoots?: readonly string[];
  /** Runs git; default: `git` from the PATH. */
  git?: GitRunner;
}

/** The OneDrive folders Windows names in its environment, which may have any name. */
export const oneDriveRootsFrom = (env: NodeJS.ProcessEnv): string[] =>
  ['OneDrive', 'OneDriveCommercial', 'OneDriveConsumer']
    .map((name) => env[name])
    .filter((value): value is string => typeof value === 'string' && isAbsolute(value));

export function createNodePlatform({
  appDirs,
  appConfigDir,
  oneDriveRoots = oneDriveRootsFrom(process.env),
  git = createGitRunner(),
}: NodePlatformOptions): Platform {
  // performance.timeOrigin is when this process started, in ms since the epoch.
  const startedAt = new Date(Math.round(performance.timeOrigin));
  const platform: Platform = {
    now: () => new Date(),
    randomBytes: (length) => new Uint8Array(randomBytes(length)),
    folder: (root) => new NodeDataFolder(root, platform, git),
    process: () => ({ pid: process.pid, hostname: hostname(), startedAt: new Date(startedAt) }),
    isProcessAlive,
    joinPath: (base, name) => join(base, name),
    inspectLocation: (path) => inspectLocation(path, appDirs, oneDriveRoots),
    appConfigDir: () => appConfigDir,
    setTimer(ms, fn) {
      const timer = setTimeout(fn, ms);
      timer.unref();
      return () => {
        clearTimeout(timer);
      };
    },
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
    private readonly gitRunner: GitRunner,
  ) {
    if (!isAbsolute(root)) throw new Error('A data folder needs an absolute path');
  }

  git(): GitRepo {
    return new NodeGit(this.root, this.gitRunner);
  }

  async readText(path: string): Promise<string> {
    const bytes = await this.readBytes(path);
    try {
      return utf8.decode(bytes);
    } catch (cause) {
      throw new FileError('not-utf8', path, { cause });
    }
  }

  writeAtomic(path: string, text: string): Promise<void> {
    return this.write(path, text);
  }

  async readBytes(path: string): Promise<Uint8Array> {
    const abs = await this.resolve(path, false);
    return new Uint8Array(await fs(path, () => readFile(abs)));
  }

  writeAtomicBytes(path: string, bytes: Uint8Array): Promise<void> {
    return this.write(path, bytes);
  }

  async sha256(path: string): Promise<string> {
    const abs = await this.resolve(path, false);
    await assertPlainFile(abs, path);
    return fs(path, async () => {
      const handle = await open(abs, 'r');
      try {
        const hash = createHash('sha256');
        for await (const chunk of handle.createReadStream({ autoClose: false })) {
          hash.update(chunk as Buffer);
        }
        return hash.digest('hex');
      } finally {
        await handle.close();
      }
    });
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
    const abs = await this.resolve(path, false);
    if ((await readTextIfExists(this, path)) !== expected) return false;
    try {
      await unlink(abs);
      return true;
    } catch (error) {
      if (isMissing(error)) return false;
      throw toFileError(path, error);
    }
  }

  async removeBackup(path: string): Promise<boolean> {
    assertBackupPath(path);
    const abs = await this.resolve(path, false);
    const kind = await kindAt(abs, path);
    if (kind === null) return false;
    // A symlink or folder named like a zip is not a backup this app wrote.
    if (kind !== 'file') throw new FileError('not-a-file', path);
    try {
      await unlink(abs);
      return true;
    } catch (error) {
      if (isMissing(error)) return false;
      throw toFileError(path, error);
    }
  }

  async moveToQuarantine(path: string, dest: string): Promise<void> {
    const parent = assertQuarantineMove(path, dest);
    const [from, to] = await Promise.all([this.resolve(path, false), this.resolve(dest, false)]);
    await assertPlainFile(from, path);
    await this.mkdir(parent);
    // rename() would replace a file at the destination: check first (decision 0029 accepts the race).
    if ((await kindAt(to, dest)) !== null) throw new FileError('exists', dest);
    await fs(path, () => moveFile(from, to));
  }

  async watch(
    listener: (event: WatchEvent) => void,
    onError?: (error: FileError) => void,
  ): Promise<Watch> {
    const realRoot = await fs('', () => this.resolveRoot());
    const kind = await kindAt(realRoot, '');
    if (kind === null) throw new FileError('not-found', '');
    if (kind !== 'directory') throw new FileError('not-a-directory', '');
    return watchFolder(realRoot, listener, onError);
  }

  private async write(path: string, content: string | Uint8Array): Promise<void> {
    const abs = await this.resolve(path, false);
    const parent = await fs(path, () => stat(dirname(abs)));
    if (!parent.isDirectory()) throw new FileError('not-a-directory', path);
    if ((await kindAt(abs, path)) === 'directory') throw new FileError('not-a-file', path);
    await fs(path, () => writeFileAtomic(abs, tempPathFor(abs, this.platform), content));
  }

  /**
   * Check a data-folder path and return it as an absolute path. Its real location (symlinks
   * resolved, as far as it exists) must be inside the folder's real location.
   */
  private async resolve(path: string, allowRoot: boolean): Promise<string> {
    const abs = join(this.root, ...dataPathSegments(path, { allowRoot }));
    const [realRoot, real] = await Promise.all([
      fs(path, () => this.resolveRoot()),
      fs(path, () => realPathAsFarAsItExists(abs)),
    ]);
    if (!isInside(realRoot, real)) throw new FileError('outside-folder', path);
    return abs;
  }

  private async resolveRoot(): Promise<string> {
    if (!this.realRoot) {
      const pending = realpath(this.root);
      // A folder that doesn't exist yet may exist on the next call: don't keep the failure.
      pending.catch(() => {
        if (this.realRoot === pending) this.realRoot = undefined;
      });
      this.realRoot = pending;
    }
    try {
      return await this.realRoot;
    } catch (error) {
      // A missing folder has nothing in it that could link out: its nearest existing ancestor
      // stands in, so kindOf("") can say it's missing and mkdir("") can create it.
      if (!isMissing(error)) throw error;
      return realPathAsFarAsItExists(this.root);
    }
  }
}

/**
 * The real path of `abs`, or of its nearest existing ancestor with the missing rest appended: a
 * part that doesn't exist can't be a symlink. Any other failure (a symlink loop, no permission)
 * is an error, so a path whose real location is unknown is never let through.
 */
async function realPathAsFarAsItExists(abs: string): Promise<string> {
  const missing: string[] = [];
  for (let p = abs; ; p = dirname(p)) {
    try {
      return join(await realpath(p), ...missing.reverse());
    } catch (error) {
      if (!isMissing(error) || dirname(p) === p) throw error;
      missing.push(relative(dirname(p), p));
    }
  }
}

/** Spec §4: refuse the app's own folders; warn about a git repository with a remote. */
export async function inspectLocation(
  path: string,
  appDirs: readonly string[],
  oneDriveRoots: readonly string[] = [],
): Promise<FolderLocation> {
  if (!isAbsolute(path)) throw new Error('A data folder needs an absolute path');
  const real = await realPathAsFarAsItExists(resolve(path));
  const resolveAll = (dirs: readonly string[]) =>
    Promise.all(dirs.map((dir) => realPathAsFarAsItExists(resolve(dir))));
  const [dirs, oneDrive] = await Promise.all([resolveAll(appDirs), resolveAll(oneDriveRoots)]);
  return {
    insideApp: dirs.some((dir) => isInside(foldCase(dir), foldCase(real))),
    gitRemote: await hasGitRemote(real),
    sync: oneDrive.some((dir) => isInside(foldCase(dir), foldCase(real)))
      ? 'onedrive'
      : syncServiceOf(real),
  };
}

// Windows and macOS file systems ignore case by default (relative() already does on Windows).
const foldCase = (path: string) => (process.platform === 'darwin' ? path.toLowerCase() : path);

/**
 * Whether the nearest git repository around `real` has a remote, read from its config file
 * without running git. A worktree or submodule has a `.git` file naming its git dir, which may
 * point on to a shared one (`commondir`). A config that can't be read counts as no remote: this
 * only decides a warning.
 */
async function hasGitRemote(real: string): Promise<boolean> {
  for (let dir = real; ; dir = dirname(dir)) {
    const dotGit = join(dir, '.git');
    const kind = await lstat(dotGit).then(kindFrom, () => null);
    if (kind !== null) return configHasRemote(dir, dotGit, kind).catch(() => false);
    if (dirname(dir) === dir) return false;
  }
}

async function configHasRemote(dir: string, dotGit: string, kind: EntryKind): Promise<boolean> {
  let gitDir = dotGit;
  if (kind === 'file') {
    const pointer = /^gitdir:\s*(.+?)\s*$/m.exec(await readFile(dotGit, 'utf8'));
    if (!pointer?.[1]) return false;
    gitDir = resolve(dir, pointer[1]);
  }
  const common = await readFile(join(gitDir, 'commondir'), 'utf8').then(
    (text) => resolve(gitDir, text.trim()),
    () => gitDir,
  );
  return /^\s*\[\s*remote\s+"/im.test(await readFile(join(common, 'config'), 'utf8'));
}

/** Whether `path` is `root` or lies inside it; both absolute and already resolved. */
export function isInside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

/**
 * Something must be at the path, and a plain file: a folder or link is no data file this app wrote,
 * a link may stand for a file it doesn't own, and opening a named pipe blocks until a writer comes.
 */
async function assertPlainFile(abs: string, path: string): Promise<void> {
  const kind = await kindAt(abs, path);
  if (kind === null) throw new FileError('not-found', path);
  if (kind !== 'file') throw new FileError('not-a-file', path);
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
