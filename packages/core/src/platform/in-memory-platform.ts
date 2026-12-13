// A Platform for tests: files live in memory, the clock moves only when told and randomness is
// seeded, so every run is repeatable. It follows the same DataFolder contract as NodePlatform.

import {
  type DataFolder,
  type DirEntry,
  type EntryKind,
  FileError,
  type FolderLocation,
  assertBackupPath,
  type Platform,
  type ProcessInfo,
  byName,
  dataPathSegments,
  readTextIfExists,
} from './platform';

type Node = { kind: 'file'; bytes: Uint8Array } | { kind: 'directory' };

const encoder = new TextEncoder();
// Like NodeDataFolder: invalid UTF-8 is an error, and a leading byte order mark is dropped.
const decoder = new TextDecoder('utf-8', { fatal: true });

export interface InMemoryPlatformOptions {
  /** Start time; default 2026-01-01T00:00:00Z. */
  now?: string | Date;
  /** Seed for randomBytes; default 1. */
  seed?: number;
  /** This process's pid (default 1000) and host name (default "test-host"). */
  pid?: number;
  hostname?: string;
  /** Folders `inspectLocation` reports as the app's own (install folder, source tree). */
  appDirs?: string[];
  /** Roots of git repositories with a remote. */
  gitRemoteRepos?: string[];
}

const trimSlashes = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);
const isWithin = (path: string, dir: string) =>
  path === dir || path.startsWith(dir === '/' ? '/' : `${dir}/`);

export class InMemoryPlatform implements Platform {
  private time: number;
  private state: number;
  /** Every file and folder, by absolute path, like one disk: nested roots see each other's files. */
  private nodes = new Map<string, Node>([['/', { kind: 'directory' }]]);
  private readonly self: ProcessInfo;
  private readonly alive = new Set<number>();
  private readonly appDirs: string[];
  private readonly gitRemoteRepos: string[];

  constructor({
    now = '2026-01-01T00:00:00Z',
    seed = 1,
    pid = 1000,
    hostname = 'test-host',
    appDirs = [],
    gitRemoteRepos = [],
  }: InMemoryPlatformOptions = {}) {
    this.appDirs = appDirs.map(trimSlashes);
    this.gitRemoteRepos = gitRemoteRepos.map(trimSlashes);
    this.time = new Date(now).getTime();
    this.state = seed >>> 0;
    this.self = { pid, hostname, startedAt: new Date(this.time) };
    this.alive.add(pid);
  }

  process(): ProcessInfo {
    return { ...this.self, startedAt: new Date(this.self.startedAt) };
  }

  /** Whether `isProcessAlive` sees a process with this pid; this platform's own pid starts alive. */
  isProcessAlive(pid: number): boolean {
    return this.alive.has(pid);
  }

  setAlive(pid: number, alive: boolean): void {
    if (alive) this.alive.add(pid);
    else this.alive.delete(pid);
  }

  /** See the same files as `other`, like two processes on one disk. */
  shareFilesWith(other: InMemoryPlatform): void {
    this.nodes = other.nodes;
  }

  joinPath(base: string, name: string): string {
    return `${trimSlashes(base)}/${name}`.replace(/^\/\//, '/');
  }

  inspectLocation(path: string): Promise<FolderLocation> {
    path = trimSlashes(path);
    return Promise.resolve({
      insideApp: this.appDirs.some((dir) => isWithin(path, dir)),
      gitRemote: this.gitRemoteRepos.some((dir) => isWithin(path, dir)),
    });
  }

  now(): Date {
    return new Date(this.time);
  }

  /** Move the clock forward. */
  advance(ms: number): void {
    this.time += ms;
  }

  randomBytes(length: number): Uint8Array {
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i++) out[i] = this.next() & 0xff;
    return out;
  }

  /** The root and its parents exist as folders once asked for, unless something else is there. */
  folder(root: string): DataFolder {
    if (!root.startsWith('/')) throw new Error('A data folder needs an absolute path');
    root = trimSlashes(root);
    const segments = root.split('/').slice(1).filter(Boolean);
    for (let i = 1; i <= segments.length; i++) {
      const key = `/${segments.slice(0, i).join('/')}`;
      if (!this.nodes.has(key)) this.nodes.set(key, { kind: 'directory' });
    }
    return new InMemoryFolder(root, this.nodes);
  }

  // mulberry32: small, fast and good enough for repeatable test ids.
  private next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
}

/* eslint-disable @typescript-eslint/require-await -- async so that errors arrive as rejections, like the real filesystem's */
class InMemoryFolder implements DataFolder {
  private readonly nodes: RootedNodes;

  constructor(
    readonly root: string,
    nodes: Map<string, Node>,
  ) {
    this.nodes = new RootedNodes(root, nodes);
  }

  async readText(path: string): Promise<string> {
    const bytes = await this.readBytes(path);
    try {
      return decoder.decode(bytes);
    } catch (cause) {
      throw new FileError('not-utf8', path, { cause });
    }
  }

  async writeAtomic(path: string, text: string): Promise<void> {
    // UTF-8 can't hold a lone surrogate; encoding writes U+FFFD instead.
    return this.writeAtomicBytes(path, encoder.encode(text));
  }

  async readBytes(path: string): Promise<Uint8Array> {
    dataPathSegments(path);
    const node = this.lookup(path);
    if (node.kind !== 'file') throw new FileError('not-a-file', path);
    return node.bytes.slice();
  }

  async writeAtomicBytes(path: string, bytes: Uint8Array): Promise<void> {
    const segments = dataPathSegments(path);
    const parent = this.lookup(segments.slice(0, -1).join('/'), path);
    if (parent.kind !== 'directory') throw new FileError('not-a-directory', path);
    if (this.nodes.get(path)?.kind === 'directory') throw new FileError('not-a-file', path);
    this.nodes.set(path, { kind: 'file', bytes: bytes.slice() });
  }

  async list(dir: string): Promise<DirEntry[]> {
    dataPathSegments(dir, { allowRoot: true });
    if (this.lookup(dir).kind !== 'directory') throw new FileError('not-a-directory', dir);
    const prefix = dir === '' ? '' : `${dir}/`;
    const entries: DirEntry[] = [];
    for (const [key, node] of this.nodes.entries()) {
      const name = key.slice(prefix.length);
      if (key.startsWith(prefix) && name !== '' && !name.includes('/')) {
        entries.push({ name, kind: node.kind });
      }
    }
    return entries.sort(byName);
  }

  async kindOf(path: string): Promise<EntryKind | null> {
    dataPathSegments(path, { allowRoot: true });
    return this.nodes.get(path)?.kind ?? null;
  }

  async mkdir(dir: string): Promise<void> {
    const segments = dataPathSegments(dir, { allowRoot: true });
    for (let i = 1; i <= segments.length; i++) {
      const key = segments.slice(0, i).join('/');
      const node = this.nodes.get(key);
      if (!node) this.nodes.set(key, { kind: 'directory' });
      else if (node.kind !== 'directory') throw new FileError('not-a-directory', dir);
    }
  }

  async createExclusive(path: string, text: string): Promise<void> {
    const segments = dataPathSegments(path);
    const parent = this.lookup(segments.slice(0, -1).join('/'), path);
    if (parent.kind !== 'directory') throw new FileError('not-a-directory', path);
    if (this.nodes.has(path)) throw new FileError('exists', path);
    this.nodes.set(path, { kind: 'file', bytes: encoder.encode(text) });
  }

  async removeIfUnchanged(path: string, expected: string): Promise<boolean> {
    if ((await readTextIfExists(this, path)) !== expected) return false;
    this.nodes.delete(path);
    return true;
  }

  async removeBackup(path: string): Promise<boolean> {
    assertBackupPath(path);
    const node = this.nodes.get(path);
    if (!node) return false;
    if (node.kind !== 'file') throw new FileError('not-a-file', path);
    this.nodes.delete(path);
    return true;
  }

  /** The node at `key`; errors name `reportAs`, the path the caller asked for. */
  private lookup(key: string, reportAs = key): Node {
    const node = this.nodes.get(key);
    if (node) return node;
    // Like the real filesystem: a file in the middle of the path is "not a directory".
    const segments = key.split('/');
    for (let i = 1; i < segments.length; i++) {
      if (this.nodes.get(segments.slice(0, i).join('/'))?.kind === 'file') {
        throw new FileError('not-a-directory', reportAs);
      }
    }
    throw new FileError('not-found', reportAs);
  }
}

/** A view of the shared nodes with keys relative to `root` ("" is the root itself). */
class RootedNodes {
  constructor(
    private readonly root: string,
    private readonly all: Map<string, Node>,
  ) {}

  private abs(key: string): string {
    if (key === '') return this.root;
    return this.root === '/' ? `/${key}` : `${this.root}/${key}`;
  }

  get(key: string): Node | undefined {
    return this.all.get(this.abs(key));
  }

  has(key: string): boolean {
    return this.all.has(this.abs(key));
  }

  set(key: string, node: Node): void {
    this.all.set(this.abs(key), node);
  }

  delete(key: string): void {
    this.all.delete(this.abs(key));
  }

  /** The nodes below the root, with relative keys. */
  *entries(): Generator<[string, Node]> {
    const prefix = this.root === '/' ? '/' : `${this.root}/`;
    for (const [key, node] of this.all) {
      if (key.startsWith(prefix) && key !== prefix) yield [key.slice(prefix.length), node];
    }
  }
}
