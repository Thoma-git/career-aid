// Version history of a data folder (spec §4 "Backups", decision 0033): a local git repository
// without a remote. Saves are noted and committed in batches, at most one commit a minute; the
// commit before a migration or restore is the backup; files are restored from any commit by
// writing them back through the data folder, never by git checkout, so nothing is deleted.
import { isRestorablePath } from '../backup/backups';
import { GitError, type GitCommit, type GitUnavailableReason } from '../platform/git';
import {
  type DataFolder,
  type Platform,
  mkdirParent,
  readTextIfExists,
} from '../platform/platform';
import { createSerial } from '../platform/serial';
import { readManifestHead } from '../repository/manifest-head';
import { RepositoryError, createRepository } from '../repository/repository';
import { type SavedChange, commitMessage, describePath, stamp } from './messages';

/**
 * What version history leaves out (spec §4): the lock, atomic-write temp files (`.tmp-` and a
 * 26-character ULID, as zip backups leave them out), quarantine and zip backups.
 */
const IGNORED = ['/.lock', `*.tmp-${'?'.repeat(26)}`, '/.quarantine/', '/.backups/'];
export const GITIGNORE = `${IGNORED.join('\n')}\n`;

export type HistoryStatus =
  | { state: 'on' }
  | { state: 'off' }
  /** `wanted`: the folder has history turned on, but git can't run it here. */
  | { state: 'unavailable'; reason: GitUnavailableReason; wanted: boolean };

export type HistoryErrorCode =
  /** History isn't on for this folder. */
  | 'off'
  /** The commit holds a path a restore can't write (excluded, or not a data-folder path). */
  | 'invalid-commit';

export class HistoryError extends Error {
  override readonly name = 'HistoryError';

  constructor(
    readonly code: HistoryErrorCode,
    readonly detail: string,
  ) {
    super(`${code}: ${detail}`);
  }
}

export interface FileRestoreResult {
  /** The commit of the state before the restore; null if it was committed already. */
  before: GitCommit | null;
  /** The commit of the restore; null if the file was already as the commit holds it. */
  restored: GitCommit | null;
}

export interface FolderRestoreResult {
  before: GitCommit | null;
  /** The files written back, sorted. */
  restored: string[];
  /** Files there before the restore that the commit doesn't hold: left in place, for the user. */
  notInCommit: string[];
  after: GitCommit | null;
}

export interface HistoryOptions {
  /** The shortest time between two timed commits; default one minute (spec §4). */
  minIntervalMs?: number;
  /** How long after a save its commit waits for others of the same batch; default 5 s. */
  quietMs?: number;
  /** A timed commit failed; its saves wait for the next commit. Log the error's class only. */
  onError?: (error: unknown) => void;
}

export interface History {
  /** On, off, or unavailable and why; read from the manifest and git each time. */
  status(): Promise<HistoryStatus>;
  /**
   * When a folder opens: with history on, make sure the repository and `.gitignore` are there
   * and commit what changed while the app was closed. Needs the write lock.
   */
  open(): Promise<HistoryStatus>;
  /** Turn history on: repository, `.gitignore`, manifest, first commit. Null if it was on. */
  enable(): Promise<GitCommit | null>;
  /** Commit what is waiting and turn history off. `.git/` stays. */
  disable(): Promise<void>;
  /** Note a save for the next commit; ignored unless history is on and open. */
  noteSave(change: SavedChange): void;
  /** Commit what is waiting now: on close, profile switch and quit. Null if nothing changed. */
  flush(): Promise<GitCommit | null>;
  /** Wait until the operations started so far, timed commits included, have finished. */
  flushed(): Promise<void>;
  /** The commits that changed a file, newest first. */
  fileHistory(path: string): Promise<GitCommit[]>;
  /** The backup before a migration or restore: a commit, or the last one if nothing changed. */
  backupBefore(reason: 'before-migration' | 'before-restore'): Promise<GitCommit>;
  /** Commit what a migration changed, as "Migrated data folder from version 1 to 2". */
  afterMigration(from: number, to: number): Promise<GitCommit | null>;
  /** A file as a commit holds it; writes nothing. Fails with the `GitError` `not-found`. */
  readAt(commit: string, path: string): Promise<Uint8Array>;
  restoreFile(commit: string, path: string): Promise<FileRestoreResult>;
  restoreFolder(commit: string): Promise<FolderRestoreResult>;
}

const SUBJECTS = {
  'before-migration': 'Saved before migration',
  'before-restore': 'Saved before restore',
} as const;

/**
 * Version history of `folder`. Pass the folder the lock returned (decision 0030), so a read-only
 * folder commits nothing. Operations that write run one at a time.
 */
export function createHistory(
  platform: Pick<Platform, 'now' | 'setTimer'>,
  folder: DataFolder,
  { minIntervalMs = 60_000, quietMs = 5_000, onError = () => undefined }: HistoryOptions = {},
): History {
  const git = folder.git();
  const repository = createRepository(folder);
  let active = false;
  let pending: SavedChange[] = [];
  let lastCommitAt = Number.NEGATIVE_INFINITY;
  let cancelTimer: (() => void) | null = null;

  const serial = createSerial();

  async function status(): Promise<HistoryStatus> {
    // Read loosely: before a migration the manifest may not fit today's schema (decision 0034).
    const wanted = (await readManifestHead(folder)).raw['versionHistory'] === true;
    const state = await git.state();
    if (state.state === 'unavailable')
      return { state: 'unavailable', reason: state.reason, wanted };
    return { state: wanted ? 'on' : 'off' };
  }

  /** Save the on/off choice in the manifest, unless it holds it already. */
  async function setWanted(on: boolean): Promise<void> {
    const manifest = await repository.read('manifest', {});
    if (manifest.versionHistory === on) return;
    await repository.write('manifest', {}, { ...manifest, versionHistory: on });
  }

  /** A repository, and a `.gitignore` with every line history needs; the user's lines stay. */
  async function prepare(): Promise<void> {
    if ((await git.state()).state === 'no-repository') await git.init();
    const current = await readTextIfExists(folder, '.gitignore');
    if (current === null) return folder.writeAtomic('.gitignore', GITIGNORE);
    const lines = new Set(current.split(/\r?\n/).map((l) => l.trim()));
    const missing = IGNORED.filter((line) => !lines.has(line));
    if (missing.length === 0) return;
    const sep = current === '' || current.endsWith('\n') ? '' : '\n';
    await folder.writeAtomic('.gitignore', `${current}${sep}${missing.join('\n')}\n`);
  }

  function stopTimer(): void {
    cancelTimer?.();
    cancelTimer = null;
  }

  function schedule(): void {
    if (cancelTimer) return;
    const now = platform.now().getTime();
    const delay = Math.max(quietMs, lastCommitAt + minIntervalMs - now);
    cancelTimer = platform.setTimer(delay, () => {
      cancelTimer = null;
      flush().catch(onError);
    });
  }

  /** Commit everything that changed, with the noted saves in the message. */
  async function commitPending(subject?: string): Promise<GitCommit | null> {
    stopTimer();
    const noted = pending;
    pending = [];
    try {
      const at = platform.now();
      // Built from what was staged, so a save that lands meanwhile is named too.
      const commit = await git.commitAll((staged) => commitMessage(noted, staged, subject), at);
      if (commit) lastCommitAt = at.getTime();
      return commit;
    } catch (error) {
      // The saves are on disk; their commit waits for the next save or flush.
      pending = [...noted, ...pending];
      throw error;
    }
  }

  function flush(): Promise<GitCommit | null> {
    return serial(() => (active ? commitPending() : Promise.resolve(null)));
  }

  function needActive(): void {
    if (!active) throw new HistoryError('off', folder.root);
  }

  async function commitInfo(id: string): Promise<GitCommit> {
    const commit = (await git.log()).find((c) => c.id === id);
    if (!commit) throw new GitError('not-found', id);
    return commit;
  }

  async function backupBefore(reason: keyof typeof SUBJECTS): Promise<GitCommit> {
    needActive();
    const commit = (await commitPending(SUBJECTS[reason])) ?? (await git.log())[0];
    if (!commit) throw new GitError('repository-state', 'no commits');
    return commit;
  }

  /**
   * A restored manifest keeps history on: the commit may be from a time it was off, and turning
   * it off is the user's choice, never a side effect of a restore. A restored manifest that no
   * longer validates is left as it is, for validation on open to report.
   */
  async function keepWanted(): Promise<void> {
    try {
      await setWanted(true);
    } catch (error) {
      if (!(error instanceof RepositoryError)) throw error;
    }
  }

  async function restoredFrom(id: string): Promise<string> {
    return `from ${stamp((await commitInfo(id)).at)}`;
  }

  return {
    status,
    flush,
    fileHistory: (path) => git.log(path),
    readAt: (commit, path) => git.readAt(commit, path),

    open: () =>
      serial(async () => {
        active = false;
        const current = await status();
        if (current.state === 'on') {
          await prepare();
          await commitPending();
          active = true;
        }
        return current;
      }),

    enable: () =>
      serial(async () => {
        const current = await status();
        if (current.state === 'on' && active) return null;
        if (current.state === 'unavailable') {
          throw new GitError('unavailable', current.reason, { reason: current.reason });
        }
        await prepare();
        await setWanted(true);
        const first = await commitPending('Turned on version history');
        active = true;
        return first;
      }),

    disable: () =>
      serial(async () => {
        if (!active) {
          // Unavailable or not opened: nothing to commit, but the choice is still saved.
          if ((await repository.read('manifest', {})).versionHistory === true) {
            await setWanted(false);
          }
          return;
        }
        await commitPending();
        await setWanted(false);
        await commitPending('Turned off version history');
        active = false;
        pending = [];
      }),

    noteSave(change) {
      if (!active) return;
      pending.push(change);
      schedule();
    },

    async flushed() {
      await serial(() => Promise.resolve());
    },

    backupBefore: (reason) => serial(() => backupBefore(reason)),

    afterMigration: (from, to) =>
      serial(async () => {
        needActive();
        return commitPending(`Migrated data folder from version ${String(from)} to ${String(to)}`);
      }),

    restoreFile: (commit, path) =>
      serial(async () => {
        needActive();
        const bytes = await git.readAt(commit, path);
        const message = `Restored ${describePath(path)} ${await restoredFrom(commit)}`;
        const before = await commitPending(SUBJECTS['before-restore']);
        await mkdirParent(folder, path);
        await folder.writeAtomicBytes(path, bytes);
        await keepWanted();
        return { before, restored: await commitPending(message) };
      }),

    restoreFolder: (commit) =>
      serial(async () => {
        needActive();
        const paths = await git.filesAt(commit);
        if (!paths.every(isRestorablePath)) throw new HistoryError('invalid-commit', commit);
        // One file at a time: each read is a git process.
        const files: [string, Uint8Array][] = [];
        for (const path of paths) files.push([path, await git.readAt(commit, path)]);
        const from = await restoredFrom(commit);
        const before = await commitPending(SUBJECTS['before-restore']);
        const head = before ?? (await git.log())[0];
        const present = head ? await git.filesAt(head.id) : [];
        try {
          for (const [path, bytes] of files) {
            await mkdirParent(folder, path);
            await folder.writeAtomicBytes(path, bytes);
          }
        } catch (error) {
          // Something in the way (a folder where the commit has a file): record what was written.
          await commitPending(`Partly restored the folder ${from}`).catch(() => undefined);
          throw error;
        }
        await keepWanted();
        const inCommit = new Set(paths);
        return {
          before,
          restored: paths,
          notInCommit: present.filter((path) => !inCommit.has(path)),
          after: await commitPending(`Restored the folder ${from}`),
        };
      }),
  };
}
