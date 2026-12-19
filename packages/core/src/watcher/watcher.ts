// The watcher (spec §4 "Writing safely", decision 0038): keeps the in-memory index in step with
// the files while a data folder is open. The app's own writes go through `repository`, which
// records each file's hash and updates the index at once, so their events are ignored by hash.
// An outside edit (the user's editor, a sync client) is checked against its schema and reindexed;
// a broken file is dropped from the index and reported, never quarantined while the app runs.
import { type DataIndex, INDEXED_KINDS, type IndexKey } from '../data-index/data-index';
import { LOCK_PATH } from '../platform/lock';
import {
  type DataFolder,
  FileError,
  type FileErrorCode,
  type Platform,
  type WatchEvent,
  isNoPlainFile,
  readTextIfExists,
  wrapFolder,
} from '../platform/platform';
import { MANIFEST_PATH } from '../repository/manifest-head';
import { type FileKey, matchPath, pathFor } from '../repository/paths';
import {
  type Repository,
  RepositoryError,
  createRepository,
  readText,
} from '../repository/repository';
import { DATA_FILES, type DataFileKindName } from '../schema/files';
import { ULID_PATTERN } from '../schema/shared';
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
/** Every data-file kind but the manifest, which asks for a reopen instead. */
const KINDS = (Object.keys(DATA_FILES) as DataFileKindName[]).filter((k) => k !== 'manifest');
const NOT_INDEXED = KINDS.filter((kind) => !INDEXED.has(kind));
const POSTING_TEXT = new RegExp(`^jobs/(${ULID_PATTERN})/posting/text\\.md$`);

type Target =
  | { type: 'lock' }
  | { type: 'manifest' }
  | { type: 'posting'; jobId: string }
  | { type: 'data'; kind: DataFileKindName; key: FileKey<DataFileKindName> };

/** What a path is to the watcher, or null for anything else (a note, a PDF, a stray file). */
function targetOf(path: string): Target | null {
  if (path === LOCK_PATH) return { type: 'lock' };
  if (path === MANIFEST_PATH) return { type: 'manifest' };
  const posting = POSTING_TEXT.exec(path);
  if (posting?.[1] !== undefined) return { type: 'posting', jobId: posting[1] };
  for (const kind of KINDS) {
    const key = matchPath(kind, path);
    if (key) return { type: 'data', kind, key };
  }
  return null;
}

const encoder = new TextEncoder();

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Watch the open folder and keep `index` in step with it until `close`. */
export async function watchDataFolder({
  platform,
  repository: given,
  index,
  onUpdate,
  debounceMs = 100,
}: WatcherOptions): Promise<DataFolderWatcher> {
  const base = given.folder;
  /** Per path, the hash of the content the index reflects: an event that finds it is no change. */
  const known = new Map<string, string>();
  /** Paths reported as broken and not yet fixed or gone. */
  const broken = new Set<string>();
  /** Data files the index doesn't hold (usage log, watchlist state), for a folder removed by hand. */
  const others = new Set<string>();
  const pending = new Map<string, () => void>();
  let queue: Promise<void> = Promise.resolve();
  let closed = false;

  const emit = (update: WatcherUpdate) => {
    if (!closed) onUpdate(update);
  };

  /** Run checks one at a time, in the order they came due. */
  const enqueue = (work: () => Promise<void>): Promise<void> => {
    const run = queue.then(work);
    queue = run.catch(() => undefined);
    return run;
  };

  /**
   * An own write: its hash is recorded first, so its event is ignored however soon it comes, and
   * taken back if the write fails. The index is updated before the write resolves.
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
    await enqueue(() => check(path, true));
  }

  const folder: DataFolder = wrapFolder(base, {
    writeAtomic: (path, text) =>
      ownWrite(path, encoder.encode(text), () => base.writeAtomic(path, text)),
    writeAtomicBytes: (path, bytes) =>
      ownWrite(path, bytes, () => base.writeAtomicBytes(path, bytes)),
  });
  const repository = createRepository(folder);

  async function hashOf(path: string): Promise<string | null> {
    try {
      return await base.sha256(path);
    } catch (error) {
      if (isNoPlainFile(error)) return null;
      throw error;
    }
  }

  const issue = (error: RepositoryError) => {
    broken.add(error.path);
    emit({
      type: 'issue',
      issue: {
        kind: 'invalid-file',
        path: error.path,
        ...describeFailure(error),
        quarantinedTo: null,
      },
    });
  };

  const removed = (path: string) => {
    known.delete(path);
    broken.delete(path);
    others.delete(path);
    emit({ type: 'removed', path });
  };

  /** Read a data file and put it in the index, or take it out; `own` writes report nothing. */
  async function syncData(
    path: string,
    target: Extract<Target, { type: 'data' }>,
    present: boolean,
    own: boolean,
  ): Promise<void> {
    const entry = { kind: target.kind, key: target.key } as IndexKey;
    const indexed = INDEXED.has(target.kind);
    try {
      if (!present) throw new RepositoryError('not-found', path);
      const value = await repository.read(target.kind, target.key);
      if (indexed) index.put({ ...entry, value } as Parameters<DataIndex['put']>[0]);
      else others.add(path);
      broken.delete(path);
      if (!own) emit({ type: 'updated', path });
    } catch (error) {
      if (!(error instanceof RepositoryError)) throw error;
      if (indexed) index.remove(entry);
      if (error.code === 'not-found') removed(path);
      else {
        if (!indexed) others.add(path);
        issue(error);
      }
    }
  }

  async function syncPostingText(
    path: string,
    jobId: string,
    present: boolean,
    own: boolean,
  ): Promise<void> {
    try {
      const text = present ? await readText(base, path) : null;
      index.setPostingText(jobId, text ?? undefined);
      if (text === null) removed(path);
      else {
        broken.delete(path);
        if (!own) emit({ type: 'updated', path });
      }
    } catch (error) {
      if (!(error instanceof RepositoryError)) throw error;
      index.setPostingText(jobId, undefined);
      issue(error);
    }
  }

  /** Bring one path's index entries in step with the file; `own`: just written by this app. */
  async function check(path: string, own = false): Promise<void> {
    const target = targetOf(path);
    if (target === null) return;
    try {
      if (target.type === 'lock') {
        // Gone, or someone else's now (a takeover replaces it within milliseconds).
        const text = await readTextIfExists(base, path);
        if (text !== lockText) emit({ type: 'reopen-needed', path });
        lockText = text;
        return;
      }
      let present = true;
      if (!own) {
        const hash = await hashOf(path);
        if (hash !== null && hash === known.get(path)) return;
        if (hash === null) known.delete(path);
        else known.set(path, hash);
        present = hash !== null;
      }
      if (target.type === 'manifest') {
        if (!own) emit({ type: 'reopen-needed', path });
      } else if (target.type === 'posting') {
        await syncPostingText(path, target.jobId, present, own);
      } else {
        await syncData(path, target, present, own);
      }
    } catch (error) {
      const code = error instanceof FileError ? error.code : 'io';
      emit({ type: 'error', path, code });
    }
  }

  /** A folder went: everything the index or the watcher knows under it is checked again. */
  async function checkFolder(dir: string): Promise<void> {
    const prefix = `${dir}/`;
    const paths = new Set([...index.paths(), ...known.keys(), ...broken, ...others]);
    for (const path of [...paths].filter((p) => p.startsWith(prefix)).sort()) await check(path);
  }

  function schedule(key: string, work: () => Promise<void>): void {
    pending.get(key)?.();
    pending.set(
      key,
      platform.setTimer(debounceMs, () => {
        pending.delete(key);
        if (!closed) void enqueue(work);
      }),
    );
  }

  const onEvent = ({ type, path }: WatchEvent) => {
    if (closed) return;
    if (type === 'remove-dir' && path === '') {
      void enqueue(() => {
        emit({ type: 'reopen-needed', path });
        return Promise.resolve();
      });
    } else if (type === 'remove-dir') schedule(`${path}/`, () => checkFolder(path));
    else schedule(path, () => check(path));
  };

  /** What `.lock` held when the watch started: the lock this app holds or was shown. */
  let lockText = await readTextIfExists(base, LOCK_PATH);
  for (const kind of NOT_INDEXED) {
    for (const key of await repository.list(kind)) others.add(pathFor(kind, key));
  }
  const watch = await base.watch(onEvent, (error) => {
    emit({ type: 'error', path: '', code: error.code });
  });

  return {
    repository,
    idle: () => queue,
    async close() {
      closed = true;
      for (const cancel of pending.values()) cancel();
      pending.clear();
      await watch.close();
      await queue;
    },
  };
}
