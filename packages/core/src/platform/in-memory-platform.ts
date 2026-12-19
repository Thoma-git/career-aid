// A Platform for tests: files live in memory, the clock moves only when told and randomness is
// seeded, so every run is repeatable. It follows the same DataFolder contract as NodePlatform.

import { syncServiceOf } from './sync';
import {
  type CommitMessage,
  GIT_DIR,
  type GitCommit,
  GitError,
  type GitRepo,
  type GitState,
  assertGitState,
  isCommitId,
  isSupportedGit,
  parseGitVersion,
} from './git';
import {
  type DataFolder,
  type DirEntry,
  type EntryKind,
  FileError,
  type FolderLocation,
  assertBackupPath,
  assertQuarantineMove,
  type Platform,
  type ProcessInfo,
  type Watch,
  type WatchEvent,
  byName,
  dataPathSegments,
  isWatchIgnored,
  readTextIfExists,
  sha256Hex,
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
  /** The installed git's version, as `git --version` prints its number; null: not installed. */
  gitVersion?: string | null;
  /** What `appConfigDir` returns; default "/config/career-aid". */
  appConfigDir?: string;
  /** Folders `inspectLocation` reports as OneDrive's, whatever their name (Windows names them). */
  oneDriveRoots?: string[];
}

const trimSlashes = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);
const isWithin = (path: string, dir: string) =>
  path === dir || path.startsWith(dir === '/' ? '/' : `${dir}/`);

interface Watcher {
  root: string;
  listener: (event: WatchEvent) => void;
}

/** The watches on one disk: every change to a file below a watched root is reported to it. */
class Watchers {
  private readonly all = new Set<Watcher>();

  add(root: string, listener: (event: WatchEvent) => void): Watch {
    const watcher: Watcher = { root, listener };
    this.all.add(watcher);
    return {
      close: () => {
        this.all.delete(watcher);
        return Promise.resolve();
      },
    };
  }

  /** Report a change at an absolute path, after the current task, like a real watch. */
  emit(type: WatchEvent['type'], abs: string): void {
    for (const watcher of this.all) {
      if (!isWithin(abs, watcher.root)) continue;
      // Only files are set or deleted one by one, so the root itself shows up only as removed.
      const path =
        abs === watcher.root ? '' : abs.slice(watcher.root === '/' ? 1 : watcher.root.length + 1);
      if (isWatchIgnored(path)) continue;
      void Promise.resolve().then(() => {
        if (this.all.has(watcher)) watcher.listener({ type, path });
      });
    }
  }
}

export class InMemoryPlatform implements Platform {
  private time: number;
  private state: number;
  /** Every file and folder, by absolute path, like one disk: nested roots see each other's files. */
  private nodes = new Map<string, Node>([['/', { kind: 'directory' }]]);
  private watchers = new Watchers();
  private readonly self: ProcessInfo;
  private readonly alive = new Set<number>();
  private readonly appDirs: string[];
  private readonly gitRemoteRepos: string[];
  /** The fake git: commits per data-folder root, like the `.git` folders on one disk. */
  private repos = new Map<string, FakeCommit[]>();
  private readonly gitVersion: string | null;
  private readonly configDir: string;
  private readonly oneDriveRoots: string[];
  private timers: { at: number; seq: number; fn: () => void }[] = [];
  private timerSeq = 0;

  constructor({
    now = '2026-01-01T00:00:00Z',
    seed = 1,
    pid = 1000,
    hostname = 'test-host',
    appDirs = [],
    gitRemoteRepos = [],
    gitVersion = '2.53.0',
    appConfigDir = '/config/career-aid',
    oneDriveRoots = [],
  }: InMemoryPlatformOptions = {}) {
    this.oneDriveRoots = oneDriveRoots.map(trimSlashes);
    this.configDir = trimSlashes(appConfigDir);
    this.gitVersion = gitVersion;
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
    this.repos = other.repos;
    this.watchers = other.watchers;
  }

  /**
   * Delete a file or a folder with everything in it, as another program would. A watch sees one
   * `remove-dir` for a folder, the least a real one reports.
   */
  removeTree(path: string): void {
    path = trimSlashes(path);
    const node = this.nodes.get(path);
    if (!node) return;
    for (const key of [...this.nodes.keys()]) if (isWithin(key, path)) this.nodes.delete(key);
    this.watchers.emit(node.kind === 'file' ? 'remove' : 'remove-dir', path);
  }

  joinPath(base: string, name: string): string {
    return `${trimSlashes(base)}/${name}`.replace(/^\/\//, '/');
  }

  inspectLocation(path: string): Promise<FolderLocation> {
    path = trimSlashes(path);
    return Promise.resolve({
      insideApp: this.appDirs.some((dir) => isWithin(path, dir)),
      gitRemote: this.gitRemoteRepos.some((dir) => isWithin(path, dir)),
      sync: this.oneDriveRoots.some((dir) => isWithin(path, dir))
        ? 'onedrive'
        : syncServiceOf(path),
    });
  }

  appConfigDir(): string {
    return this.configDir;
  }

  now(): Date {
    return new Date(this.time);
  }

  /** Move the clock forward, running the timers that come due on the way, in order. */
  advance(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      const next = this.timers
        .filter((t) => t.at <= end)
        .sort((a, b) => a.at - b.at || a.seq - b.seq)[0];
      if (!next) break;
      this.timers = this.timers.filter((t) => t !== next);
      this.time = Math.max(this.time, next.at);
      next.fn();
    }
    this.time = end;
  }

  setTimer(ms: number, fn: () => void): () => void {
    const timer = { at: this.time + Math.max(0, ms), seq: this.timerSeq++, fn };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((t) => t !== timer);
    };
  }

  /** How many timers are waiting. */
  pendingTimers(): number {
    return this.timers.length;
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
    return new InMemoryFolder(root, this.nodes, this.repos, this.gitVersion, this.watchers);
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
    private readonly repos: Map<string, FakeCommit[]>,
    private readonly gitVersion: string | null,
    private readonly watchers: Watchers,
  ) {
    this.nodes = new RootedNodes(root, nodes, watchers);
  }

  async watch(listener: (event: WatchEvent) => void): Promise<Watch> {
    if (this.nodes.get('')?.kind !== 'directory') throw new FileError('not-found', '');
    return this.watchers.add(this.root, listener);
  }

  git(): GitRepo {
    return new FakeGit(this.root, this.nodes, this.repos, this.gitVersion);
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

  async sha256(path: string): Promise<string> {
    return sha256Hex(await this.readBytes(path));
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

  async moveToQuarantine(path: string, dest: string): Promise<void> {
    const parent = assertQuarantineMove(path, dest);
    const node = this.lookup(path);
    if (node.kind !== 'file') throw new FileError('not-a-file', path);
    if (this.nodes.has(dest)) throw new FileError('exists', dest);
    await this.mkdir(parent);
    this.nodes.set(dest, node);
    this.nodes.delete(path);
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

interface FakeCommit extends GitCommit {
  files: Map<string, Uint8Array>;
}

/**
 * Git as far as history uses it. `.gitignore` is read in the form history writes it: `/name` or
 * `/name/` for a top-level entry, a `*` and `?` pattern or a plain name for any file name.
 */
class FakeGit implements GitRepo {
  constructor(
    private readonly root: string,
    private readonly nodes: RootedNodes,
    private readonly repos: Map<string, FakeCommit[]>,
    private readonly version: string | null,
  ) {}

  async state(): Promise<GitState> {
    if (this.version === null) return { state: 'unavailable', reason: 'not-installed' };
    const parsed = parseGitVersion(`git version ${this.version}`);
    if (!parsed || !isSupportedGit(parsed)) {
      return { state: 'unavailable', reason: 'too-old', version: this.version };
    }
    const node = this.nodes.get(GIT_DIR);
    if (!node) return { state: 'no-repository', version: this.version };
    // A .git this fake didn't make stands for one another program made: foreign.
    if (node.kind !== 'directory' || !this.repos.has(this.root)) {
      return { state: 'unavailable', reason: 'foreign-repository', version: this.version };
    }
    return { state: 'ready', version: this.version };
  }

  async init(): Promise<void> {
    await this.need('no-repository');
    this.nodes.set(GIT_DIR, { kind: 'directory' });
    this.repos.set(this.root, []);
  }

  async commitAll(message: CommitMessage, at: Date): Promise<GitCommit | null> {
    const commits = await this.commits();
    const files = this.snapshot();
    const staged = changed(commits.at(-1)?.files ?? new Map<string, Uint8Array>(), files);
    if (staged.length === 0) return null;
    const text = typeof message === 'string' ? message : message(staged);
    if (text === null) return null;
    const commit: FakeCommit = {
      // Letters in every id, like real ones, so case matters.
      id: `c0ffee${(commits.length + 1).toString(16).padStart(34, '0')}`,
      at: new Date(Math.floor(at.getTime() / 1000) * 1000),
      subject: text.split('\n')[0] ?? '',
      files,
    };
    commits.push(commit);
    return publicCommit(commit);
  }

  async log(path?: string): Promise<GitCommit[]> {
    if (path !== undefined) dataPathSegments(path);
    const commits = await this.commits();
    return commits
      .filter((c, i) => {
        if (path === undefined) return true;
        const before = commits[i - 1]?.files.get(path);
        const now = c.files.get(path);
        return !(before === undefined ? now === undefined : now && sameBytes(before, now));
      })
      .reverse()
      .map(publicCommit);
  }

  async readAt(commit: string, path: string): Promise<Uint8Array> {
    dataPathSegments(path);
    const bytes = (await this.find(commit)).files.get(path);
    if (!bytes) throw new GitError('not-found', `${commit}:${path}`);
    return bytes.slice();
  }

  async filesAt(commit: string): Promise<string[]> {
    return [...(await this.find(commit)).files.keys()].sort();
  }

  private async find(id: string): Promise<FakeCommit> {
    const commit = isCommitId(id) ? (await this.commits()).find((c) => c.id === id) : undefined;
    if (!commit) throw new GitError('not-found', id);
    return commit;
  }

  private async need(wanted: 'ready' | 'no-repository'): Promise<void> {
    assertGitState(await this.state(), wanted);
  }

  private async commits(): Promise<FakeCommit[]> {
    await this.need('ready');
    return this.repos.get(this.root) ?? [];
  }

  /** The files a commit would hold now. */
  private snapshot(): Map<string, Uint8Array> {
    const ignored = ignoreRules(this.nodes.get('.gitignore'));
    const files = new Map<string, Uint8Array>();
    for (const [path, node] of this.nodes.entries()) {
      if (node.kind !== 'file' || isIgnored(path, ignored)) continue;
      files.set(path, node.bytes.slice());
    }
    return files;
  }
}

const publicCommit = ({ id, at, subject }: FakeCommit): GitCommit => ({
  id,
  at: new Date(at),
  subject,
});

const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

function changed(before: Map<string, Uint8Array>, after: Map<string, Uint8Array>): string[] {
  const paths = new Set([...before.keys(), ...after.keys()]);
  return [...paths]
    .filter((p) => {
      const a = before.get(p);
      const b = after.get(p);
      return !a || !b || !sameBytes(a, b);
    })
    .sort();
}

type IgnoreRule = { top: string } | { name: RegExp };

function ignoreRules(node: Node | undefined): IgnoreRule[] {
  const rules: IgnoreRule[] = [{ top: GIT_DIR }];
  if (node?.kind !== 'file') return rules;
  for (const raw of decoder.decode(node.bytes).split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    if (line.startsWith('/')) rules.push({ top: line.slice(1).replace(/\/$/, '') });
    else {
      const source = line
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/\?/g, '.');
      rules.push({ name: new RegExp(`^${source}$`) });
    }
  }
  return rules;
}

function isIgnored(path: string, rules: IgnoreRule[]): boolean {
  const segments = path.split('/');
  return rules.some((rule) =>
    'top' in rule ? segments[0] === rule.top : segments.some((s) => rule.name.test(s)),
  );
}

/**
 * A view of the shared nodes with keys relative to `root` ("" is the root itself). Every file it
 * sets or deletes is reported to the watches.
 */
class RootedNodes {
  constructor(
    private readonly root: string,
    private readonly all: Map<string, Node>,
    private readonly watchers: Watchers,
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
    if (node.kind === 'file') this.watchers.emit('change', this.abs(key));
  }

  delete(key: string): void {
    const node = this.all.get(this.abs(key));
    this.all.delete(this.abs(key));
    if (node) this.watchers.emit(node.kind === 'file' ? 'remove' : 'remove-dir', this.abs(key));
  }

  /** The nodes below the root, with relative keys. */
  *entries(): Generator<[string, Node]> {
    const prefix = this.root === '/' ? '/' : `${this.root}/`;
    for (const [key, node] of this.all) {
      if (key.startsWith(prefix) && key !== prefix) yield [key.slice(prefix.length), node];
    }
  }
}
