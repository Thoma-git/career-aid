// The workspace session (spec §4 "First run", decision 0041): the one data folder the app has
// open, and the welcome screen's ways to get one: create, open, try the example data, recreate a
// manifest, take over a lock. Operations run one at a time. Core reaches the folder picker and
// the demo copy only through `deps`.
import type { AppConfigStore } from '../app-config/app-config';
import { errorTag } from '../error-tag';
import { presetFor } from '../locale/presets';
import { type ClearedLock, type ReadOnlyLock, type WriteLock } from '../platform/lock';
import type { DataFolder, Platform } from '../platform/platform';
import { createSerial } from '../platform/serial';
import {
  CreateFolderError,
  type CreateWarning,
  type ManifestFields,
  createDataFolder,
} from '../repository/create';
import { readManifestHead } from '../repository/manifest-head';
import { DEFAULT_THEME_ID } from '../schema/cv';
import type { LocalePreset } from '../schema/manifest';
import { Text } from '../schema/shared';
import { type OpenOptions, type OpenedFolder, openDataFolder } from '../validation/open-folder';
import { recreateManifest as recreate } from '../validation/recreate-manifest';
import type {
  ActionResult,
  OpenFolderState,
  SessionState,
  StartProblem,
  UiLanguage,
} from './state';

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

interface Current {
  /** Null for a newer folder: nothing was read. */
  opened: OpenedFolder | null;
  state: OpenFolderState;
  /** The daily backup or history open started after the open; awaited before the lock goes. */
  background: Promise<void>;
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
    log(`${what} failed: ${errorTag(error)}`);
  };

  /** Close the open folder; `next` is the folder replacing it, which a demo discard must spare. */
  async function closeCurrent(next?: string): Promise<void> {
    const closing = current;
    current = null;
    if (!closing) return;
    const { opened, state } = closing;
    await closing.background;
    if (opened?.lock.mode === 'write') {
      if (!state.demo) await opened.history.flush().catch(failed('history flush'));
      await opened.lock.release().catch(failed('lock release'));
    }
    if (state.demo && state.root !== next) {
      await deps.demo.discard(state.root).catch(failed('demo discard'));
    }
    log(`data folder closed${state.demo ? ' (demo)' : ''}`);
  }

  /** Make a newly opened folder the current one; the one open until now closes only then. */
  async function adopt(
    state: OpenFolderState,
    opened: OpenedFolder | null,
    warnings: CreateWarning[],
  ): Promise<ActionResult> {
    await closeCurrent(state.root);
    current = { opened, state, background: opened ? afterOpen(opened, state) : Promise.resolve() };
    lastFolder = null;
    return { outcome: 'opened', state, warnings };
  }

  /**
   * Remember the folder, then make the daily backup or open the history. The backup zips the
   * whole folder, so it runs after the open returns.
   */
  async function afterOpen(
    { lock, manifest, history, backups }: OpenedFolder,
    state: OpenFolderState,
  ) {
    if (state.demo) return;
    await deps.config
      .recordOpen(state.root, manifest.profileName)
      .catch(failed('recording the folder'));
    if (lock.mode !== 'write') return;
    if (manifest.versionHistory === true) {
      await history.open().then(() => undefined, failed('history open'));
    } else {
      await backups.ensureDaily().then(() => undefined, failed('daily backup'));
    }
  }

  /** Open `root`, set `current` or `pending`, and say what happened. */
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
        return { outcome: 'not-a-data-folder', path: root };
      case 'manifest-missing':
      case 'manifest-invalid':
        log(`data folder open: ${result.outcome}`);
        pending = { kind: 'recreate', root };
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
      case 'newer':
        log(`data folder opened read-only (newer-schema ${String(result.reason.found)})`);
        return adopt(
          {
            status: 'open',
            root,
            name: await nameOfNewer(result.folder),
            demo,
            readOnly: result.reason,
            issues: { files: 0, references: 0, conflicts: 0 },
          },
          null,
          warnings,
        );
      case 'opened': {
        const { lock: held, manifest } = result;
        logCleared(held.cleared);
        const issues = {
          files: result.issues.length,
          references: result.references.length,
          conflicts: result.conflicts.length,
        };
        log(
          `data folder opened (${held.mode === 'write' ? 'write' : `read-only ${held.reason.kind}`}${demo ? ', demo' : ''}): ` +
            `${String(issues.files)} file issues, ${String(issues.references)} references, ${String(issues.conflicts)} conflict copies`,
        );
        return adopt(
          {
            status: 'open',
            root,
            name: manifest.profileName,
            demo,
            readOnly: held.mode === 'read-only' ? held.reason : null,
            issues,
          },
          result,
          warnings,
        );
      }
    }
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
      if (current) {
        current.state = { ...current.state, readOnly: taken.reason };
        if (current.opened) current.opened = { ...current.opened, lock: taken };
      } else {
        pending = { kind: 'take-over', root, lock: taken };
      }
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
        if (current?.state.root === root) {
          return { outcome: 'opened', state: current.state, warnings: [] };
        }
        return openAt(root);
      });
    },

    // The demo copy is this operation's: it goes again unless it opened.
    openDemo: () =>
      serial(async () => {
        const root = await deps.demo.create();
        const result = await openAt(root, { demo: true }).catch(async (error: unknown) => {
          await deps.demo.discard(root).catch(failed('demo discard'));
          throw error;
        });
        if (result.outcome !== 'opened') {
          pending = null;
          await deps.demo.discard(root).catch(failed('demo discard'));
        }
        return result;
      }),

    recreateManifest: (language) =>
      serial(async () => {
        if (pending?.kind !== 'recreate') return { outcome: 'nothing-to-do' };
        const { root } = pending;
        const result = await recreate(platform, root, fields(language), deps.openOptions);
        log(`manifest recreate: ${result.outcome}`);
        if (result.outcome === 'locked') {
          pending = null;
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
          return takeOverLock(current.state.root, current.opened.lock, current.state.demo);
        }
        if (pending?.kind === 'take-over') {
          return takeOverLock(pending.root, pending.lock, false);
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
async function nameOfNewer(folder: DataFolder): Promise<string | null> {
  try {
    const { raw } = await readManifestHead(folder);
    const name = Text.safeParse((raw as { profileName?: unknown }).profileName);
    return name.success ? name.data : null;
  } catch {
    return null;
  }
}
