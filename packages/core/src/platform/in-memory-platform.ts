// A Platform for tests: files live in memory, the clock moves only when told and randomness is
// seeded, so every run is repeatable. It follows the same DataFolder contract as NodePlatform.

import {
  type DataFolder,
  type DirEntry,
  type EntryKind,
  FileError,
  type Platform,
  byName,
  dataPathSegments,
} from './platform';

type Node = { kind: 'file'; text: string } | { kind: 'directory' };

export interface InMemoryPlatformOptions {
  /** Start time; default 2026-01-01T00:00:00Z. */
  now?: string | Date;
  /** Seed for randomBytes; default 1. */
  seed?: number;
}

export class InMemoryPlatform implements Platform {
  private time: number;
  private state: number;
  private readonly roots = new Map<string, Map<string, Node>>();

  constructor({ now = '2026-01-01T00:00:00Z', seed = 1 }: InMemoryPlatformOptions = {}) {
    this.time = new Date(now).getTime();
    this.state = seed >>> 0;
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

  folder(root: string): DataFolder {
    if (!root.startsWith('/')) throw new Error('A data folder needs an absolute path');
    root = root.length > 1 ? root.replace(/\/+$/, '') : root;
    let nodes = this.roots.get(root);
    if (!nodes) {
      nodes = new Map([['', { kind: 'directory' }]]);
      this.roots.set(root, nodes);
    }
    return new InMemoryFolder(root, nodes);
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
  constructor(
    readonly root: string,
    private readonly nodes: Map<string, Node>,
  ) {}

  async readText(path: string): Promise<string> {
    dataPathSegments(path);
    const node = this.lookup(path);
    if (node.kind !== 'file') throw new FileError('not-a-file', path);
    // UTF-8 decoding on disk drops a leading byte order mark.
    return node.text.startsWith('\uFEFF') ? node.text.slice(1) : node.text;
  }

  async writeAtomic(path: string, text: string): Promise<void> {
    const segments = dataPathSegments(path);
    const parent = this.lookup(segments.slice(0, -1).join('/'), path);
    if (parent.kind !== 'directory') throw new FileError('not-a-directory', path);
    if (this.nodes.get(path)?.kind === 'directory') throw new FileError('not-a-file', path);
    // UTF-8 can't hold a lone surrogate; encoding writes U+FFFD instead.
    this.nodes.set(path, { kind: 'file', text: text.toWellFormed() });
  }

  async list(dir: string): Promise<DirEntry[]> {
    dataPathSegments(dir, { allowRoot: true });
    if (this.lookup(dir).kind !== 'directory') throw new FileError('not-a-directory', dir);
    const prefix = dir === '' ? '' : `${dir}/`;
    const entries: DirEntry[] = [];
    for (const [key, node] of this.nodes) {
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
