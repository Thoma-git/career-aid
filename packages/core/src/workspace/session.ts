// The workspace session (spec §4 "First run", decision 0041): the one data folder the app has
// open, and the welcome screen's ways to get one: create, open, try the example data, recreate a
// manifest, take over a lock. Operations run one at a time. Core reaches the folder picker and
// the demo copy only through `deps`.
import type { AppConfigStore } from '../app-config/app-config';
import { presetFor } from '../locale/presets';
import {
  type ClearedLock,
  type LockHeldReason,
  type LockResult,
  type ReadOnlyReason,
} from '../platform/lock';
import type { Platform } from '../platform/platform';
import { createSerial } from '../platform/serial';
import {
  CreateFolderError,
  type CreateFolderErrorCode,
  type CreateWarning,
  type ManifestFields,
  createDataFolder,
} from '../repository/create';
import { readManifestHead } from '../repository/manifest-head';
import { DEFAULT_THEME_ID } from '../schema/cv';
import type { LocalePreset } from '../schema/manifest';
import { type OpenOptions, type OpenedFolder, openDataFolder } from '../validation/open-folder';
import { recreateManifest as recreate } from '../validation/recreate-manifest';

/** The app's UI languages (decision 0024). */
export type UiLanguage = 'de' | 'en';

/** The locale a new data folder gets from the UI language: one of the finished presets. */
export const LOCALE_FOR_LANGUAGE: Readonly<Record<UiLanguage, LocalePreset>> = {
  de: 'de-CH',
  en: 'en-international',
};

export type FolderPurpose = 'create' | 'open';

export interface WorkspaceDeps {
  platform: Platform;
  config: AppConfigStore;
  /** The app's version, for a new manifest's `createdWithAppVersion`. */
  appVersion: string;
  /** The computer's user name: a new manifest's `profileName` until the profile editor changes it. */
  userName: string;
  /** The OS folder picker; null when cancelled. */
  pickFolder: (purpose: FolderPurpose) => Promise<string | null>;
  demo: {
    /** Copy the example data into a new temporary folder and return its absolute path. */
    create: () => Promise<string>;
    /** Delete a folder `create` made. */
    discard: (root: string) => Promise<void>;
  };
  /** The main log: outcomes, counts, codes; never a path or folder content. */
  log: (line: string) => void;
  /** Passed to every `openDataFolder` (tests set migrations and history timing). */
  openOptions?: Omit<OpenOptions, 'lock'>;
}

export interface IssueCounts {
  files: number;
  references: number;
  conflicts: number;
}

export interface OpenFolderState {
  status: 'open';
  root: string;
  /** The manifest's `profileName`; null for a newer folder whose manifest doesn't say. */
  name: string | null;
  demo: boolean;
  /** Why it opened read-only; null when the app can write. */
  readOnly: ReadOnlyReason | null;
  issues: IssueCounts;
}

/** Why the last folder didn't open at start. */
export type StartProblem =
  | 'not-a-data-folder'
  | 'manifest-missing'
  | 'manifest-invalid'
  | 'locked-needs-migration'
  | 'failed';

export type SessionState =
  | {
      status: 'none';
      /** The folder opened last, if reopening it at start didn't work. */
      lastFolder: { name: string; path: string; problem: StartProblem } | null;
    }
  | OpenFolderState;

export type ActionResult =
  | { outcome: 'cancelled' }
  /** Create refused the picked folder (spec §4): say why under the choice. */
  | { outcome: 'refused'; code: CreateFolderErrorCode; path: string }
  | { outcome: 'not-a-data-folder'; path: string }
  /** Offer `recreateManifest()`. */
  | { outcome: 'manifest-missing' | 'manifest-invalid'; path: string }
  /** Offer `takeOver()`: the folder needs a migration, and another process holds the lock. */
  | {
      outcome: 'locked-needs-migration';
      path: string;
      reason: LockHeldReason;
      found: number;
      supported: number;
    }
  /** `takeOver()` found the lock changed since it was shown: still held, with the new holder. */
  | { outcome: 'still-locked'; reason: LockHeldReason }
  /** `recreateManifest()` or `takeOver()` with nothing to act on. */
  | { outcome: 'nothing-to-do' }
  | { outcome: 'opened'; state: OpenFolderState; warnings: CreateWarning[] };

export interface WorkspaceSession {
  /** Reopen the last folder; call once at start. `state()` waits for it. */
  start(): Promise<void>;
  state(): Promise<SessionState>;
  create(language: UiLanguage): Promise<ActionResult>;
  open(): Promise<ActionResult>;
  openDemo(): Promise<ActionResult>;
  /** Write a new manifest for the folder the last open found without a usable one, and open it. */
  recreateManifest(language: UiLanguage): Promise<ActionResult>;
  /** Take the lock of the open read-only folder, or of the last `locked-needs-migration`. */
  takeOver(): Promise<ActionResult>;
  /** Save pending history, release the lock, discard a demo copy. Nothing open is fine. */
  close(): Promise<void>;
}

type WriteLock = Extract<LockResult, { mode: 'write' }>;
type ReadOnlyLock = Extract<LockResult, { mode: 'read-only' }>;

interface Current {
  root: string;
  demo: boolean;
  /** Null for a newer folder: nothing was read. */
  opened: OpenedFolder | null;
  state: OpenFolderState;
}

/** What the last open left to act on. */
type Pending =
  | { kind: 'recreate'; root: string }
  | { kind: 'take-over'; root: string; lock: ReadOnlyLock }
  | null;

export function createWorkspaceSession(deps: WorkspaceDeps): WorkspaceSession {
  const { platform, log } = deps;
  const serial = createSerial();
  let current: Current | null = null;
  let pending: Pending = null;
  let lastFolder: Extract<SessionState, { status: 'none' }>['lastFolder'] = null;

  const fields = (language: UiLanguage): ManifestFields => {
    const locale = LOCALE_FOR_LANGUAGE[language];
    return {
      createdWithAppVersion: deps.appVersion,
      profileName: deps.userName.trim() || 'career-aid',
      defaultDocumentLanguage: presetFor(locale).defaults.documentLanguage,
      locale,
      defaultThemeId: DEFAULT_THEME_ID,
    };
  };

  const logCleared = (cleared: ClearedLock | undefined) => {
    if (!cleared) return;
    const { why, holder } = cleared;
    log(
      holder
        ? `lock cleared (${why}): pid ${String(holder.pid)} on ${holder.hostname}, started ${holder.startedAt}`
        : `lock cleared (${why}): unreadable lock`,
    );
  };

  const failed = (what: string) => (error: unknown) => {
    log(`${what} failed: ${error instanceof Error ? error.name : typeof error}${codeOf(error)}`);
  };

  /** Close the open folder; `next` is the folder replacing it, which a demo discard must spare. */
  async function closeCurrent(next?: string): Promise<void> {
    const closing = current;
    current = null;
    if (!closing) return;
    const lock = closing.opened?.lock;
    if (closing.opened && lock?.mode === 'write') {
      if (!closing.demo) await closing.opened.history.flush().catch(failed('history flush'));
      await lock.release().catch(failed('lock release'));
    }
    if (closing.demo && closing.root !== next) {
      await deps.demo.discard(closing.root).catch(failed('demo discard'));
    }
    log(`data folder closed${closing.demo ? ' (demo)' : ''}`);
  }

  /** Open `root` (nothing else open), set `current` or `pending`, and say what happened. */
  async function openAt(
    root: string,
    {
      demo = false,
      lock,
      warnings = [],
    }: { demo?: boolean; lock?: WriteLock; warnings?: CreateWarning[] } = {},
  ): Promise<ActionResult> {
    pending = null;
    const result = await openDataFolder(platform, root, {
      ...deps.openOptions,
      ...(lock && { lock }),
    });
    switch (result.outcome) {
      case 'not-a-data-folder':
        log('data folder open: not-a-data-folder');
        if (demo) await deps.demo.discard(root).catch(failed('demo discard'));
        return { outcome: 'not-a-data-folder', path: root };
      case 'manifest-missing':
      case 'manifest-invalid':
        log(`data folder open: ${result.outcome}`);
        if (demo) {
          await deps.demo.discard(root).catch(failed('demo discard'));
        } else {
          pending = { kind: 'recreate', root };
        }
        return { outcome: result.outcome, path: root };
      case 'locked-needs-migration':
        log('data folder open: locked-needs-migration');
        logCleared(result.lock.cleared);
        pending = { kind: 'take-over', root, lock: result.lock };
        return {
          outcome: 'locked-needs-migration',
          path: root,
          reason: result.lock.reason,
          found: result.found,
          supported: result.supported,
        };
      case 'newer': {
        log(`data folder opened read-only (newer-schema ${String(result.reason.found)})`);
        const state: OpenFolderState = {
          status: 'open',
          root,
          name: await nameOfNewer(result.folder),
          demo,
          readOnly: result.reason,
          issues: { files: 0, references: 0, conflicts: 0 },
        };
        // The folder open until now closes only once this one has opened.
        await closeCurrent(root);
        current = { root, demo, opened: null, state };
        lastFolder = null;
        return { outcome: 'opened', state, warnings };
      }
      case 'opened':
        return opened(root, demo, result, warnings);
    }
  }

  async function opened(
    root: string,
    demo: boolean,
    result: OpenedFolder,
    warnings: CreateWarning[],
  ): Promise<ActionResult> {
    const { lock, manifest } = result;
    logCleared(lock.cleared);
    const issues: IssueCounts = {
      files: result.issues.length,
      references: result.references.length,
      conflicts: result.conflicts.length,
    };
    const state: OpenFolderState = {
      status: 'open',
      root,
      name: manifest.profileName,
      demo,
      readOnly: lock.mode === 'read-only' ? lock.reason : null,
      issues,
    };
    // The folder open until now closes only once this one has opened.
    await closeCurrent(root);
    current = { root, demo, opened: result, state };
    lastFolder = null;
    log(
      `data folder opened (${lock.mode === 'write' ? 'write' : `read-only ${lock.reason.kind}`}${demo ? ', demo' : ''}): ` +
        `${String(issues.files)} file issues, ${String(issues.references)} references, ${String(issues.conflicts)} conflict copies`,
    );
    if (!demo) {
      await deps.config
        .recordOpen(root, manifest.profileName)
        .catch(failed('recording the folder'));
      if (lock.mode === 'write') {
        if (manifest.versionHistory === true) {
          await result.history.open().catch(failed('history open'));
        } else {
          await result.backups.ensureDaily().catch(failed('daily backup'));
        }
      }
    }
    return { outcome: 'opened', state, warnings };
  }

  async function createAt(root: string, language: UiLanguage): Promise<ActionResult> {
    let made;
    try {
      made = await createDataFolder(platform, root, fields(language));
    } catch (error) {
      if (!(error instanceof CreateFolderError)) throw error;
      log(`data folder create refused: ${error.code}`);
      return { outcome: 'refused', code: error.code, path: error.path };
    }
    log(`data folder created${made.warnings.length ? ` (${made.warnings.join(', ')})` : ''}`);
    return openAt(made.root, { lock: made.lock, warnings: made.warnings });
  }

  async function takeOverLock(
    root: string,
    lock: ReadOnlyLock,
    demo: boolean,
  ): Promise<ActionResult> {
    const taken = await lock.takeOver();
    if (taken.mode === 'read-only') {
      log(`lock take-over: still held (${taken.reason.kind})`);
      pending = current ? null : { kind: 'take-over', root, lock: taken };
      if (current?.opened) current.opened = { ...current.opened, lock: taken };
      if (current) current.state = { ...current.state, readOnly: taken.reason };
      return { outcome: 'still-locked', reason: taken.reason };
    }
    log('lock taken over');
    logCleared(taken.cleared);
    // The read-only folder held no lock; it is replaced once the new open succeeds.
    return openAt(root, { demo, lock: taken });
  }

  return {
    start: () =>
      serial(async () => {
        const last = deps.config.lastOpened();
        if (!last) return;
        let problem: StartProblem;
        try {
          const result = await openAt(last.path);
          if (result.outcome === 'opened') return;
          problem = result.outcome as StartProblem;
        } catch (error) {
          failed('reopening the last folder')(error);
          problem = 'failed';
        }
        lastFolder = { name: last.displayName, path: last.path, problem };
      }),

    state: () =>
      serial(() => Promise.resolve<SessionState>(current?.state ?? { status: 'none', lastFolder })),

    // The picker runs outside the queue, so a dialog left open never holds up `close` on quit.
    // The open folder stays open until the picked one has opened.
    create: async (language) => {
      const root = await deps.pickFolder('create');
      if (root === null) return { outcome: 'cancelled' };
      return serial(() => createAt(root, language));
    },

    open: async () => {
      const root = await deps.pickFolder('open');
      if (root === null) return { outcome: 'cancelled' };
      return serial(async () => {
        // Its own lock would make it read-only: it is open already.
        if (current?.root === root)
          return { outcome: 'opened', state: current.state, warnings: [] };
        return openAt(root);
      });
    },

    openDemo: () =>
      serial(async () => {
        pending = null;
        return openAt(await deps.demo.create(), { demo: true });
      }),

    recreateManifest: (language) =>
      serial(async () => {
        if (pending?.kind !== 'recreate') return { outcome: 'nothing-to-do' };
        const { root } = pending;
        pending = null;
        const result = await recreate(platform, root, fields(language), deps.openOptions);
        log(`manifest recreate: ${result.outcome}`);
        if (result.outcome === 'locked') {
          return { outcome: 'still-locked', reason: result.reason };
        }
        const reopened = await openAt(root);
        // An older manifest is left for the migration; if that still gives no usable manifest,
        // recreating again would change nothing.
        if (
          result.outcome === 'not-needed' &&
          (reopened.outcome === 'manifest-missing' || reopened.outcome === 'manifest-invalid')
        ) {
          pending = null;
          return { outcome: 'nothing-to-do' };
        }
        return reopened;
      }),

    takeOver: () =>
      serial(async () => {
        if (current?.opened?.lock.mode === 'read-only') {
          return takeOverLock(current.root, current.opened.lock, current.demo);
        }
        if (pending?.kind === 'take-over') {
          const { root, lock } = pending;
          pending = null;
          return takeOverLock(root, lock, false);
        }
        return { outcome: 'nothing-to-do' };
      }),

    close: () =>
      serial(async () => {
        pending = null;
        await closeCurrent();
      }),
  };
}

/** A newer manifest's `profileName`, if it still has a usable one. */
async function nameOfNewer(folder: Parameters<typeof readManifestHead>[0]): Promise<string | null> {
  try {
    const { raw } = await readManifestHead(folder);
    const name = (raw as { profileName?: unknown }).profileName;
    return typeof name === 'string' && /\S/.test(name) ? name : null;
  } catch {
    return null;
  }
}

/** An error's `code`, if it has a short one: ` <code>`, or nothing. */
function codeOf(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[\w-]{1,40}$/.test(code) ? ` ${code}` : '';
}
