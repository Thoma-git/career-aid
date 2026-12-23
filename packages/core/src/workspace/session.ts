// The workspace session (spec §4 "First run", decision 0041): the one data folder the app has
// open, and the welcome screen's ways to get one: create, open, try the example data, recreate a
// manifest, take over a lock; and the Repair Center's actions on what the open found (decision
// 0043). Operations run one at a time. Core reaches the folder picker, the demo copy and the
// system's editor and file manager only through `deps`.
import type { AppConfigStore } from '../app-config/app-config';
import { errorTag } from '../error-tag';
import { presetFor } from '../locale/presets';
import { type ClearedLock, type ReadOnlyLock, type WriteLock } from '../platform/lock';
import { quarantineOne } from '../validation/quarantine';
import {
  type FixDeps,
  type FixResult,
  type RestoreSourceRef,
  applyFix,
  pathRestoreSources,
  restorePath,
  restoreSources,
} from '../validation/fixes';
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
import {
  type OpenOptions,
  type OpenResult,
  type OpenedFolder,
  openDataFolder,
} from '../validation/open-folder';
import { recreateManifest as recreate } from '../validation/recreate-manifest';
import {
  type Findings,
  type Found,
  actionsFor,
  allFindings,
  carryQuarantined,
  issueId,
  putBack,
  revealTarget,
  toRepairIssue,
} from './repair';
import type {
  ActionResult,
  IssueCounts,
  OpenFolderState,
  RepairAction,
  RepairList,
  RepairOutcome,
  RepairResult,
  RestoreSourceItem,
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
export type RevealHow = 'open' | 'show';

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
  /**
   * Open `path`, relative to the data folder at `root`, in the system's editor, or show it in the
   * file manager; false if the system couldn't. The app checks that it stays inside `root`.
   */
  reveal: (root: string, path: string, how: RevealHow) => Promise<boolean>;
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
  /** The Repair Center: what the open found, and the actions on it, by issue id (decision 0043). */
  repair: RepairCenter;
}

export interface RepairCenter {
  /** The issues not discarded; empty with nothing open. */
  list(): Promise<RepairList>;
  /** Apply a reference issue's suggested fix, then check the folder again. */
  applyFix(id: string): Promise<RepairResult>;
  /** The backups and commits that hold the issue's file; null if it offers no restore. */
  restoreSources(id: string): Promise<RestoreSourceItem[] | null>;
  /** Restore the issue's file from `source`, or else the newest, then check again. */
  restore(id: string, source?: RestoreSourceRef): Promise<RepairResult>;
  /** Put a quarantined file back if it passes now; otherwise check the folder again. */
  revalidate(id: string): Promise<RepairResult>;
  /** Check the folder again under the lock it holds. */
  revalidateAll(): Promise<RepairResult>;
  /** After the person confirmed: hide the issue, or move a conflict copy to the quarantine. */
  discard(id: string): Promise<RepairResult>;
  /** Open the issue's file in the system editor, or show it in the file manager. */
  reveal(id: string, how: RevealHow): Promise<RepairResult>;
}

interface Current {
  /** Null for a newer folder: nothing was read. */
  opened: OpenedFolder | null;
  state: OpenFolderState;
  /** The daily backup or history open started after the open; awaited before the lock goes. */
  background: Promise<void>;
  /** What the opens of this folder found, quarantined files kept until resolved. */
  findings: Findings;
  /** Ids of the issues the person discarded; they stay hidden while the folder is open. */
  dismissed: Set<string>;
}

const NO_FINDINGS: Findings = { files: [], references: [], conflicts: [] };

const findingsOf = (opened: OpenedFolder): Findings => ({
  files: opened.issues,
  references: opened.references,
  conflicts: opened.conflicts,
});

/** The issues not discarded. */
const visible = ({ findings, dismissed }: Current): Found[] =>
  allFindings(findings).filter((issue) => !dismissed.has(issueId(issue)));

function countsOf({ findings, dismissed }: Pick<Current, 'findings' | 'dismissed'>): IssueCounts {
  const shown = (list: readonly Found[]) =>
    list.filter((issue) => !dismissed.has(issueId(issue))).length;
  return {
    files: shown(findings.files),
    references: shown(findings.references),
    conflicts: shown(findings.conflicts),
  };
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
    current = {
      opened,
      state,
      background: opened ? afterOpen(opened, state) : Promise.resolve(),
      findings: opened ? findingsOf(opened) : NO_FINDINGS,
      dismissed: new Set(),
    };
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
    return settle(result, root, { demo, warnings });
  }

  /** Set `current` or `pending` from an open's result, and say what happened. */
  async function settle(
    result: OpenResult,
    root: string,
    { demo, warnings }: { demo: boolean; warnings: CreateWarning[] },
  ): Promise<ActionResult> {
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
        const issues = countsOf({ findings: findingsOf(result), dismissed: new Set() });
        logOpened(held, issues, demo ? ', demo' : '');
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

  function logOpened(held: OpenedFolder['lock'], issues: IssueCounts, note: string) {
    log(
      `data folder opened (${held.mode === 'write' ? 'write' : `read-only ${held.reason.kind}`}${note}): ` +
        `${String(issues.files)} file issues, ${String(issues.references)} references, ${String(issues.conflicts)} conflict copies`,
    );
  }

  /**
   * Check the open folder again (decision 0043): validation on open under the lock it holds, so
   * the index and the issues match the files. Quarantined files found earlier are kept until
   * resolved; discarded issues stay hidden. A folder that no longer opens is closed, and `state()`
   * says why, as at start.
   */
  async function recheck(): Promise<'checked' | 'closed'> {
    const was = current;
    if (!was?.opened) return 'checked';
    const { opened, state } = was;
    await was.background;
    const held = opened.lock.mode === 'write' ? opened.lock : undefined;
    // The next open makes a new history: the saves noted so far are committed first.
    if (held && !state.demo) await opened.history.flush().catch(failed('history flush'));
    const result = await openDataFolder(platform, state.root, {
      ...deps.openOptions,
      ...(held && { lock: held }),
    });
    if (result.outcome === 'opened') {
      const findings = await carryQuarantined(result.lock.folder, was.findings.files, {
        files: result.issues,
        references: result.references,
        conflicts: result.conflicts,
      });
      const issues = countsOf({ findings, dismissed: was.dismissed });
      const next: OpenFolderState = {
        ...state,
        name: result.manifest.profileName,
        readOnly: result.lock.mode === 'read-only' ? result.lock.reason : null,
        issues,
      };
      // A read-only folder whose lock came free is now writable: remember it, back it up.
      const gotLock = !held && result.lock.mode === 'write';
      // The new open's history starts closed: open it before any fix notes a save to it.
      if (held && !state.demo && result.manifest.versionHistory === true) {
        await result.history.open().then(() => undefined, failed('history open'));
      }
      current = {
        ...was,
        opened: result,
        state: next,
        background: gotLock ? afterOpen(result, next) : Promise.resolve(),
        findings,
      };
      logOpened(result.lock, issues, ', again');
      return 'checked';
    }
    // Any other outcome released the lock.
    log(`data folder check: ${result.outcome}`);
    current = null;
    if (state.demo) {
      await deps.demo.discard(state.root).catch(failed('demo discard'));
      return 'closed';
    }
    const settled = await settle(result, state.root, { demo: false, warnings: [] });
    if (settled.outcome === 'opened') return 'checked';
    lastFolder = {
      name: state.name ?? state.root,
      path: state.root,
      problem: settled.outcome as StartProblem,
    };
    return 'closed';
  }

  function repairList(): RepairList {
    if (!current) return { issues: [], readOnly: true };
    const readOnly = current.state.readOnly !== null;
    return {
      issues: visible(current).map((issue) => toRepairIssue(issue, readOnly)),
      readOnly,
    };
  }

  const repairResult = (outcome: RepairOutcome): RepairResult => ({ outcome, list: repairList() });

  /** The issue with this id, if it offers `action`; else the outcome to answer with. */
  function issueFor(id: string, action: RepairAction): Found | 'not-found' | 'not-allowed' {
    if (!current) return 'not-found';
    const issue = visible(current).find((found) => issueId(found) === id);
    if (!issue) return 'not-found';
    const readOnly = current.state.readOnly !== null;
    return actionsFor(issue, readOnly).includes(action) ? issue : 'not-allowed';
  }

  /** What a fix needs; null without the write lock. */
  function fixDeps(): FixDeps | null {
    const opened = current?.opened;
    if (opened?.lock.mode !== 'write') return null;
    const { lock, repository, backups, history } = opened;
    return { platform, lock, repository, backups, history };
  }

  /** Run a repair action on the issue with `id`, in the queue. */
  const act = (
    id: string,
    action: RepairAction,
    run: (issue: Found, deps: FixDeps | null) => Promise<RepairOutcome>,
  ) =>
    serial(async () => {
      const issue = issueFor(id, action);
      if (typeof issue === 'string') return repairResult(issue);
      return repairResult(await run(issue, fixDeps()));
    });

  /** A fix's answer; written or stale, the folder is checked again. */
  async function afterFix(result: FixResult): Promise<RepairOutcome> {
    log(`repair: ${result.outcome}`);
    if (result.outcome === 'no-source' || result.outcome === 'blocked') return result.outcome;
    return (await recheck()) === 'closed' ? 'closed' : result.outcome;
  }

  const recheckOutcome = async (outcome: RepairOutcome): Promise<RepairOutcome> =>
    (await recheck()) === 'closed' ? 'closed' : outcome;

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
          return { outcome: 'in-use', reason: result.reason };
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

    repair: {
      list: () => serial(() => Promise.resolve(repairList())),

      applyFix: (id) =>
        act(id, 'apply-fix', async (issue, fix) => {
          if (!fix || issue.kind === 'invalid-file' || issue.kind === 'conflict-copy') {
            return 'not-allowed';
          }
          return afterFix(await applyFix(fix, issue));
        }),

      restoreSources: (id) =>
        serial(async () => {
          const issue = issueFor(id, 'restore');
          const fix = fixDeps();
          if (typeof issue === 'string' || !fix) return null;
          let sources;
          if (issue.kind === 'invalid-file') sources = await pathRestoreSources(fix, issue.path);
          else if (
            issue.kind === 'missing-job' ||
            issue.kind === 'snapshot-file-missing' ||
            issue.kind === 'snapshot-file-changed'
          )
            sources = await restoreSources(fix, issue);
          else return null;
          return sources.map(({ at, ...ref }) => ({ ...ref, at: at.toISOString() }));
        }),

      restore: (id, source) =>
        act(id, 'restore', async (issue, fix) => {
          if (!fix) return 'not-allowed';
          if (issue.kind === 'invalid-file') {
            return afterFix(
              await restorePath(fix, issue.path, {
                quarantined: issue.quarantinedTo !== null,
                ...(source && { source }),
              }),
            );
          }
          if (
            issue.kind === 'missing-job' ||
            issue.kind === 'snapshot-file-missing' ||
            issue.kind === 'snapshot-file-changed'
          ) {
            return afterFix(await applyFix(fix, issue, source ? { source } : {}));
          }
          return 'not-allowed';
        }),

      revalidate: (id) =>
        act(id, 'revalidate', async (issue, fix) => {
          if (!fix || issue.kind !== 'invalid-file' || issue.quarantinedTo === null) {
            return recheckOutcome('checked');
          }
          const target = current?.opened?.manifest.schemaVersion;
          const result = await putBack(
            {
              lock: fix.lock,
              history: fix.history,
              target: target ?? 1,
              ...(deps.openOptions?.migrations && { migrations: deps.openOptions.migrations }),
            },
            issue,
          );
          log(`repair put back: ${result.outcome}`);
          switch (result.outcome) {
            case 'applied':
              return recheckOutcome('applied');
            case 'still-invalid': {
              if (current) {
                const updated = { ...result.failure, kind: issue.kind, path: issue.path };
                current.findings = {
                  ...current.findings,
                  files: current.findings.files.map((file) =>
                    file === issue ? { ...updated, quarantinedTo: issue.quarantinedTo } : file,
                  ),
                };
              }
              return 'still-invalid';
            }
            case 'stale':
              return recheckOutcome('checked');
            case 'blocked':
              return 'blocked';
          }
        }),

      revalidateAll: () =>
        serial(async () => {
          if (!current) return repairResult('not-found');
          return repairResult(await recheckOutcome('checked'));
        }),

      discard: (id) =>
        act(id, 'discard', async (issue, fix) => {
          if (issue.kind === 'conflict-copy') {
            if (!fix) return 'not-allowed';
            const moved = await quarantineOne(fix.lock.folder, issue.path, platform.now());
            log(`repair discard conflict copy: ${moved ? 'moved' : 'stayed'}`);
            return moved ? recheckOutcome('discarded') : 'blocked';
          }
          if (current) {
            current.dismissed.add(issueId(issue));
            current.state = { ...current.state, issues: countsOf(current) };
          }
          log(`repair discard: ${issue.kind}`);
          return 'discarded';
        }),

      reveal: async (id, how) => {
        // Found in the queue, opened outside it: the system's editor may take a while to start.
        const target = await serial(async () => {
          const issue = issueFor(id, how);
          const folder = current?.opened?.lock.folder;
          if (typeof issue === 'string') return issue;
          if (!current || !folder) return 'not-found';
          const path = await revealTarget(folder, issue, how);
          return path === null ? 'not-found' : { root: current.state.root, path };
        });
        if (typeof target === 'string') return repairResult(target);
        const ok = await deps.reveal(target.root, target.path, how).catch((error: unknown) => {
          failed('reveal')(error);
          return false;
        });
        return repairResult(ok ? 'revealed' : 'reveal-failed');
      },
    },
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
