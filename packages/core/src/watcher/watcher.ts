// The watcher (spec §4 "Writing safely", decision 0038): keeps the in-memory index in step with
// the files while a data folder is open. The app's own writes go through `repository`, which
// records each file's hash and updates the index at once, so their events are ignored by hash.
// An outside edit (the user's editor, a sync client) is checked against its schema and reindexed;
// a broken file is dropped from the index and reported, never quarantined while the app runs.
import {
  type DataIndex,
  INDEXED_KINDS,
  type IndexKey,
  NOT_INDEXED_KINDS,
} from '../data-index/data-index';
import { LOCK_PATH } from '../platform/lock';
import {
  type DataFolder,
  FileError,
  type FileErrorCode,
  type Platform,
  type WatchEvent,
  isNoPlainFile,
  sha256Hex,
  wrapFolder,
} from '../platform/platform';
import { createSerial } from '../platform/serial';
import { MANIFEST_PATH } from '../repository/manifest-head';
import {
  type FileKey,
  WRITING_STYLE_PATH,
  dataKindOf,
  matchPath,
  matchPostingTextPath,
  pathFor,
} from '../repository/paths';
import {
  type Repository,
  RepositoryError,
  createRepository,
  readText,
} from '../repository/repository';
import type { DataFileKindName } from '../schema/files';
import { conflictOriginalOf } from '../validation/conflict-copies';
import type { FileIssue } from '../validation/open-folder';
import { describeFailure } from '../validation/quarantine';

/** What the watcher tells the app; paths only, never file content. */
export type WatcherUpdate =
  /** The file is valid as it now is, and the index holds it (if it holds that kind). */
  | { type: 'updated'; path: string }
  /** The file is gone, and so are its index entries. */
  | { type: 'removed'; path: string }
  /** The file no longer reads; it is out of the index and stays where it is. */
  | { type: 'issue'; issue: FileIssue }
  /**
   * The manifest changed, `.lock` went or was replaced, or the folder itself went (`path` ""):
   * run validation on open again.
   */
  | { type: 'reopen-needed'; path: string }
  /**
   * A sync client left a conflict copy of `original` (decision 0039); it stays where it is. Sent
   * once while the copy is there.
   */
  | { type: 'conflict-copy'; path: string; original: string }
  /** A conflict copy reported before is gone. */
  | { type: 'conflict-copy-removed'; path: string }
  /** A file couldn't be checked, or the watch itself failed (`path` ""). */
  | { type: 'error'; path: string; code: FileErrorCode };

export interface WatcherOptions {
  platform: Pick<Platform, 'setTimer'>;
  /** The open folder's repository, on the lock's folder, so a read-only lock still holds. */
  repository: Repository;
  index: DataIndex;
  onUpdate: (update: WatcherUpdate) => void;
  /** How long a path must stay quiet before it is read; default 100 ms. */
  debounceMs?: number;
}

export interface DataFolderWatcher {
  /**
   * Writes through here, and through its `folder`, record their hash and update the index before
   * they resolve.
   */
  readonly repository: Repository;
  /** Resolves once every check that is due has run; a change still in its debounce waits. */
  idle(): Promise<void>;
  /** Stop watching; pending checks are dropped. */
  close(): Promise<void>;
}

const INDEXED: ReadonlySet<DataFileKindName> = new Set(INDEXED_KINDS);

type Target =
  /** The manifest or `.lock`: any change to them means "open the folder again". */
  | { type: 'reopen' }
  | { type: 'posting'; jobId: string }
  /** The writing style: a change is reported, but the index doesn't hold it. */
  | { type: 'writing-style' }
  | { type: 'data'; kind: DataFileKindName; key: FileKey<DataFileKindName> };

/** What a path is to the watcher, or null for anything else (a note, a PDF, a stray file). */
function targetOf(path: string): Target | null {
  if (path === LOCK_PATH || path === MANIFEST_PATH) return { type: 'reopen' };
  if (path === WRITING_STYLE_PATH) return { type: 'writing-style' };
  const jobId = matchPostingTextPath(path);
  if (jobId !== null) return { type: 'posting', jobId };
  // The manifest is handled above, so any kind found here is an ordinary data file.
  const kind = dataKindOf(path);
  const key = kind && matchPath(kind, path);
  return kind && key ? { type: 'data', kind, key } : null;
}

const encoder = new TextEncoder();

const issueOf = (error: RepositoryError): WatcherUpdate => ({
  type: 'issue',
  issue: { kind: 'invalid-file', path: error.path, ...describeFailure(error), quarantinedTo: null },
});

/** Watch the open folder and keep `index` in step with it until `close`. */
export async function watchDataFolder({
  platform,
  repository: given,
  index,
  onUpdate,
  debounceMs = 100,
}: WatcherOptions): Promise<DataFolderWatcher> {
  const base = given.folder;
  /**
   * Per path, the hash of the content the index reflects (for the manifest and `.lock`, the
   * content at the start): an event that finds the same hash is no change.
   */
  const known = new Map<string, string>();
  /** Data files the index doesn't hold that were there at the start, for a folder removed by hand. */
  const others = new Set<string>();
  /** Conflict copies already reported, so a change to one isn't sent again. */
  const conflicts = new Set<string>();
  const pending = new Map<string, () => void>();
  const serial = createSerial();
  let closed = false;

  const emit = (update: WatcherUpdate | null) => {
    if (update && !closed) onUpdate(update);
  };

  async function hashOf(path: string): Promise<string | null> {
    try {
      return await base.sha256(path);
    } catch (error) {
      if (isNoPlainFile(error)) return null;
      throw error;
    }
  }

  /** Take a file that is gone (or no plain file) out of the index. */
  function drop(path: string, target: Target): WatcherUpdate | null {
    if (target.type === 'reopen') return null;
    if (target.type === 'posting') index.setPostingText(target.jobId, undefined);
    else if (target.type === 'data' && INDEXED.has(target.kind))
      index.remove({ kind: target.kind, key: target.key } as IndexKey);
    others.delete(path);
    return { type: 'removed', path };
  }

  /** Read a file that is there and bring the index in step: updated, or an issue. */
  async function sync(path: string, target: Target): Promise<WatcherUpdate | null> {
    if (target.type === 'reopen') return null;
    if (target.type === 'writing-style') return { type: 'updated', path };
    try {
      if (target.type === 'posting') {
        const text = await readText(base, path);
        if (text === null) return drop(path, target);
        index.setPostingText(target.jobId, text);
      } else {
        const value = await repository.read(target.kind, target.key);
        if (INDEXED.has(target.kind)) {
          index.put({ kind: target.kind, key: target.key, value } as Parameters<
            DataIndex['put']
          >[0]);
        }
      }
      return { type: 'updated', path };
    } catch (error) {
      if (!(error instanceof RepositoryError)) throw error;
      if (error.code === 'not-found') return drop(path, target);
      drop(path, target);
      return issueOf(error);
    }
  }

  /** An event's check: skip it if the hash is the one the index reflects, else sync and report. */
  async function check(path: string): Promise<void> {
    const target = targetOf(path);
    try {
      if (target === null) {
        await checkConflictCopy(path);
        return;
      }
      const hash = await hashOf(path);
      if (hash !== null && hash === known.get(path)) return;
      // A manifest or lock that was already gone needs no second reopen.
      if (target.type === 'reopen' && hash === null && !known.has(path)) return;
      if (hash === null) known.delete(path);
      else known.set(path, hash);
      if (target.type === 'reopen') emit({ type: 'reopen-needed', path });
      else emit(hash === null ? drop(path, target) : await sync(path, target));
    } catch (error) {
      emit({ type: 'error', path, code: error instanceof FileError ? error.code : 'io' });
    }
  }

  /** A conflict copy is reported when it appears and when it goes, not when it changes. */
  async function checkConflictCopy(path: string): Promise<void> {
    const original = conflictOriginalOf(path);
    if (original === null) return;
    if ((await base.kindOf(path)) !== 'file') {
      if (conflicts.delete(path)) emit({ type: 'conflict-copy-removed', path });
    } else if (!conflicts.has(path)) {
      conflicts.add(path);
      emit({ type: 'conflict-copy', path, original });
    }
  }

  /**
   * An own write: its hash is recorded first, so its event is ignored however soon it comes, and
   * taken back if the write fails. The index is updated before the write resolves, silently.
   */
  async function ownWrite(path: string, bytes: Uint8Array, write: () => Promise<void>) {
    const before = known.get(path);
    known.set(path, await sha256Hex(bytes));
    try {
      await write();
    } catch (error) {
      if (before === undefined) known.delete(path);
      else known.set(path, before);
      throw error;
    }
    const target = targetOf(path);
    if (target) await serial(() => sync(path, target));
  }

  const folder: DataFolder = wrapFolder(base, {
    writeAtomic: (path, text) =>
      ownWrite(path, encoder.encode(text), () => base.writeAtomic(path, text)),
    writeAtomicBytes: (path, bytes) =>
      ownWrite(path, bytes, () => base.writeAtomicBytes(path, bytes)),
  });
  const repository = createRepository(folder);

  /** A folder went: everything the index or the watcher knows under it is checked again. */
  async function checkFolder(dir: string): Promise<void> {
    const prefix = `${dir}/`;
    const paths = new Set([...index.paths(), ...known.keys(), ...others, ...conflicts]);
    for (const path of [...paths].filter((p) => p.startsWith(prefix)).sort()) await check(path);
  }

  function schedule(key: string, work: () => Promise<void>): void {
    pending.get(key)?.();
    pending.set(
      key,
      platform.setTimer(debounceMs, () => {
        pending.delete(key);
        if (!closed) void serial(work);
      }),
    );
  }

  const onEvent = ({ type, path }: WatchEvent) => {
    if (closed) return;
    if (type === 'remove-dir' && path === '') {
      // The folder itself went: nothing in it needs checking, it must be opened again.
      emit({ type: 'reopen-needed', path });
    } else if (type === 'remove-dir') schedule(`${path}/`, () => checkFolder(path));
    else schedule(path, () => check(path));
  };

  // The manifest and the lock as they are now, so only a real change to them asks for a reopen.
  const [lockHash, manifestHash, styleHash, listed] = await Promise.all([
    hashOf(LOCK_PATH),
    hashOf(MANIFEST_PATH),
    // Only this one file: it must not cost the folder its watcher.
    hashOf(WRITING_STYLE_PATH).catch(() => null),
    Promise.all(
      NOT_INDEXED_KINDS.map(async (kind) =>
        (await repository.list(kind)).map((key) => pathFor(kind, key)),
      ),
    ),
  ]);
  if (lockHash !== null) known.set(LOCK_PATH, lockHash);
  if (manifestHash !== null) known.set(MANIFEST_PATH, manifestHash);
  if (styleHash !== null) known.set(WRITING_STYLE_PATH, styleHash);
  for (const path of listed.flat()) others.add(path);
  const watch = await base.watch(onEvent, (error) => {
    emit({ type: 'error', path: '', code: error.code });
  });

  return {
    repository,
    idle: () => serial(() => Promise.resolve()),
    async close() {
      closed = true;
      for (const cancel of pending.values()) cancel();
      pending.clear();
      await watch.close();
      await serial(() => Promise.resolve());
    },
  };
}
