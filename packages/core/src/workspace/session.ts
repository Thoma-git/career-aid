// The workspace session (spec §4 "First run", decision 0041): the one data folder the app has
// open, and the welcome screen's ways to get one: create, open, try the example data, recreate a
// manifest, take over a lock; and the Repair Center's actions on what the open found (decision
// 0043); switching between known folders, and the watcher that runs while one is open (decision
// 0044). Operations run one at a time. Core reaches the folder picker, the demo copy and the
// system's editor and file manager only through `deps`.
import type { AppConfigStore, WorkspaceAccent } from '../app-config/app-config';
import { errorTag } from '../error-tag';
import { presetFor } from '../locale/presets';
import { type ClearedLock, LOCK_PATH, type ReadOnlyLock, type WriteLock } from '../platform/lock';
import { quarantineOne } from '../validation/quarantine';
import {
  type FixDeps,
  type FixResult,
  type RestoreSourceRef,
  applyFix,
  isRestoreIssue,
  pathRestoreSources,
  restorePath,
  restoreSources,
} from '../validation/fixes';
import { type DataFolder, type Platform, compareCodeUnits } from '../platform/platform';
import { createSerial } from '../platform/serial';
import { type CriteriaService, createCriteriaService } from '../profile/criteria-service';
import { type ProfileService, type ProfileTarget, createProfileService } from '../profile/service';
import { type WritingStyleService, createWritingStyleService } from '../profile/writing-style';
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
  type FileIssue,
  type OpenOptions,
  type OpenResult,
  type OpenedFolder,
  openDataFolder,
} from '../validation/open-folder';
import { recreateManifest as recreate } from '../validation/recreate-manifest';
import type { Repository } from '../repository/repository';
import { type DataFolderWatcher, type WatcherUpdate, watchDataFolder } from '../watcher/watcher';
import {
  type Findings,
  type Found,
  actionsFor,
  allFindings,
  carryQuarantined,
  isReferenceIssue,
  issueId,
  putBack,
  revealTarget,
  toRepairIssue,
} from './repair';
import type {
  ActionResult,
  ForgetOutcome,
  ShowOutcome,
  SwitchResult,
  TakeOverTarget,
  IssueCounts,
  KnownWorkspace,
  OpenFolderState,
  RepairAction,
  RepairList,
  RepairOutcome,
  RepairResult,
  RestoreSourceItem,
  RevealHow,
  SessionState,
  StartProblem,
  UiLanguage,
  WorkspaceChange,
} from './state';

/** The locale a new data folder gets from the UI language: one of the finished presets. */
export const LOCALE_FOR_LANGUAGE: Readonly<Record<UiLanguage, LocalePreset>> = {
  de: 'de-CH',
  en: 'en-international',
};

export type FolderPurpose = 'create' | 'open';

/** The demo's accent stripe: never one a folder of the person's own is likely to have first. */
const DEMO_ACCENT: WorkspaceAccent = 'graphite';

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
  /** Open the data folder at `root` in the file manager; false if the system couldn't. */
  showFolder: (root: string) => Promise<boolean>;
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
  /**
   * Take the lock of the open read-only folder (`open`, its banner), or of the folder the last
   * `locked-needs-migration` offered it for (`offered`, that notice). The caller names it, since
   * both can be waiting at once.
   */
  takeOver(target: TakeOverTarget): Promise<ActionResult>;
  /** Save pending history, release the lock, discard a demo copy. Nothing open is fine. */
  close(): Promise<void>;
  /** The app config's folders, newest first, the open one marked (decision 0044). */
  known(): Promise<KnownWorkspace[]>;
  /** Open the known folder at `path`; the current one closes once it has opened. */
  switchTo(path: string): Promise<SwitchResult>;
  /** Remove a known folder from the list; its files are never touched. Not the open folder. */
  forget(path: string): Promise<ForgetOutcome>;
  /** Open the known folder at `path` in the file manager, open in the app or not. */
  show(path: string): Promise<ShowOutcome>;
  /** Record the open folder's sync note as shown, and clear it from the state. */
  dismissSyncNote(): Promise<void>;
  /** Hear about changes the renderer didn't ask for (the watcher); returns the way to stop. */
  onChange(listener: (change: WorkspaceChange) => void): () => void;
  /** The Repair Center: what the open found, and the actions on it, by issue id (decision 0043). */
  repair: RepairCenter;
  /** The master profile of the open folder; its calls run in the session's queue (decision 0045). */
  profile: ProfileService;
  /** What the person looks for, and how they write (decision 0048); in the queue too. */
  criteria: CriteriaService;
  writingStyle: WritingStyleService;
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

type AfterOpen = Pick<Current, 'recorded' | 'background'>;
const NOTHING_AFTER_OPEN: AfterOpen = {
  recorded: Promise.resolve(),
  background: Promise.resolve(),
};

interface Current {
  /** Null for a newer folder: nothing was read. */
  opened: OpenedFolder | null;
  state: OpenFolderState;
  /** Recording the folder in the app config, started after the open; the known list waits for it. */
  recorded: Promise<void>;
  /**
   * Recording it, then the daily backup or history open, started after the open; awaited before
   * the lock goes.
   */
  background: Promise<void>;
  /** What the opens of this folder found, quarantined files kept until resolved. */
  findings: Findings;
  /** Ids of the issues the person discarded; they stay hidden while the folder is open. */
  dismissed: Set<string>;
  /** Keeps the index in step with outside edits (decision 0038); null if it didn't start. */
  watcher: DataFolderWatcher | null;
}

/** What a fix needs, with the open the session holds the write lock of. */
type Fixing = FixDeps & { opened: OpenedFolder };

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

/** The order the open sorts its findings in. */
const byPath = (a: { path: string }, b: { path: string }) => compareCodeUnits(a.path, b.path);

const sameItems = <T>(a: readonly T[], b: readonly T[]) =>
  a.length === b.length && a.every((item, i) => item === b[i]);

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
  const listeners = new Set<(change: WorkspaceChange) => void>();
  /** Counts watcher starts and stops: an update from a watcher no longer running is dropped. */
  let watchRun = 0;

  const signal = (...changed: WorkspaceChange['changed'][]) => {
    for (const each of changed) {
      for (const listener of listeners) listener({ changed: each });
    }
  };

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
    await unwatch(closing);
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
      ...(opened ? afterOpen(opened, state) : NOTHING_AFTER_OPEN),
      findings: opened ? findingsOf(opened) : NO_FINDINGS,
      dismissed: new Set(),
      watcher: null,
    };
    lastFolder = null;
    await watch(current);
    return { outcome: 'opened', state, warnings };
  }

  /**
   * Where the session writes: the watcher's repository, so its own writes never come back as
   * outside edits (decision 0044); the open's while no watcher runs.
   */
  const repositoryOf = (entry: Current, opened: OpenedFolder): Repository =>
    entry.watcher?.repository ?? opened.repository;

  /** Start watching the folder `entry` has open; a failure leaves it open without a watcher. */
  async function watch(entry: Current): Promise<void> {
    const { opened } = entry;
    if (!opened) return;
    const run = ++watchRun;
    try {
      entry.watcher = await watchDataFolder({
        platform,
        repository: opened.repository,
        index: opened.index,
        onUpdate: (update) => {
          // Applied in the queue, so it never runs in the middle of an operation.
          serial(() => onWatcherUpdate(run, update)).catch(failed('watcher update'));
        },
      });
    } catch (error) {
      failed('watcher start')(error);
    }
  }

  async function unwatch(entry: Current): Promise<void> {
    watchRun++;
    const { watcher } = entry;
    entry.watcher = null;
    await watcher?.close().catch(failed('watcher close'));
  }

  /** Fold a watcher update into the findings, or check the folder again (decision 0044). */
  async function onWatcherUpdate(run: number, update: WatcherUpdate): Promise<void> {
    if (run !== watchRun || !current?.opened) return;
    const entry = current;
    const { files, conflicts } = entry.findings;
    /** The file issues without those `drop` matches, whose ids then no longer hide a new issue. */
    const withoutFiles = (drop: (issue: FileIssue) => boolean) => {
      const kept: FileIssue[] = [];
      for (const issue of files) {
        if (drop(issue)) entry.dismissed.delete(issueId(issue));
        else kept.push(issue);
      }
      return kept;
    };
    let nextFiles = files;
    let nextConflicts = conflicts;
    switch (update.type) {
      case 'reopen-needed':
        log(`watcher: reopen needed${update.path === LOCK_PATH ? ' (lock)' : ''}`);
        await recheck({ relock: update.path === LOCK_PATH });
        signal('state', 'issues', 'data');
        return;
      case 'error':
        log(`watcher: error ${update.code}`);
        return;
      case 'conflict-copy':
        if (conflicts.some((c) => c.path === update.path)) return;
        nextConflicts = [
          ...conflicts,
          { kind: 'conflict-copy', path: update.path, original: update.original },
        ];
        nextConflicts.sort(byPath);
        break;
      case 'conflict-copy-removed':
        nextConflicts = conflicts.filter((c) => c.path !== update.path);
        break;
      // The index took the change (or, for `issue`, dropped the file).
      case 'updated':
        nextFiles = withoutFiles((f) => f.path === update.path);
        signal('data');
        break;
      case 'removed':
        nextFiles = withoutFiles((f) => f.path === update.path && f.quarantinedTo === null);
        signal('data');
        break;
      case 'issue':
        nextFiles = [...withoutFiles((f) => f.path === update.issue.path), update.issue];
        nextFiles.sort(byPath);
        signal('data');
        break;
    }
    if (sameItems(nextFiles, files) && sameItems(nextConflicts, conflicts)) return;
    entry.findings = { ...entry.findings, files: nextFiles, conflicts: nextConflicts };
    entry.state = { ...entry.state, issues: countsOf(entry) };
    // The counts are in the state.
    signal('issues', 'state');
  }

  /**
   * Remember the folder, then make the daily backup or open the history. The backup zips the
   * whole folder, so both run after the open returns.
   */
  function afterOpen(
    { lock, manifest, history, backups }: OpenedFolder,
    state: OpenFolderState,
  ): AfterOpen {
    if (state.demo) return NOTHING_AFTER_OPEN;
    const recorded = deps.config
      .recordOpen(state.root, manifest.profileName, state.accent)
      .catch(failed('recording the folder'));
    const background = recorded.then(async () => {
      if (lock.mode !== 'write') return;
      if (manifest.versionHistory === true) {
        await history.open().then(() => undefined, failed('history open'));
      } else {
        await backups.ensureDaily().then(() => undefined, failed('daily backup'));
      }
    });
    return { recorded, background };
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
            ...(await looks(root, demo)),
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
            ...(await looks(root, demo)),
          },
          result,
          warnings,
        );
      }
    }
  }

  /** The accent and the sync note of a folder being opened (decision 0044). */
  async function looks(
    root: string,
    demo: boolean,
  ): Promise<{ accent: WorkspaceAccent; syncNote: OpenFolderState['syncNote'] }> {
    if (demo) return { accent: DEMO_ACCENT, syncNote: null };
    const syncNote = await deps.config.syncNote(root).catch((error: unknown) => {
      failed('sync check')(error);
      return null;
    });
    return { accent: deps.config.accentFor(root), syncNote };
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
  async function recheck({ relock = false } = {}): Promise<'checked' | 'closed'> {
    const was = current;
    if (!was?.opened) return 'checked';
    const { opened, state } = was;
    await unwatch(was);
    await was.background;
    let held = opened.lock.mode === 'write' ? opened.lock : undefined;
    // The next open makes a new history: the saves noted so far are committed first.
    if (held && !state.demo) await opened.history.flush().catch(failed('history flush'));
    // `.lock` went or changed: it may no longer be ours. A release removes only our own, unchanged.
    if (held && relock) {
      await held.release().catch(failed('lock release'));
      held = undefined;
    }
    let result: OpenResult;
    try {
      // A thrown error releases a lock passed in.
      result = await openDataFolder(platform, state.root, {
        ...deps.openOptions,
        ...(held && { lock: held }),
      });
    } catch (error) {
      failed('data folder check')(error);
      await closeChecked(state);
      if (!state.demo) {
        lastFolder = { name: state.name ?? state.root, path: state.root, problem: 'failed' };
      }
      return 'closed';
    }
    if (result.outcome === 'opened') {
      const findings = await carryQuarantined(
        result.lock.folder,
        was.findings.files,
        findingsOf(result),
      );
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
        ...(gotLock ? afterOpen(result, next) : NOTHING_AFTER_OPEN),
        findings,
        watcher: null,
      };
      logOpened(result.lock, issues, ', again');
      await watch(current);
      return 'checked';
    }
    // Any other outcome released the lock.
    log(`data folder check: ${result.outcome}`);
    await closeChecked(state);
    if (state.demo) return 'closed';
    const settled = await settle(result, state.root, { demo: false, warnings: [] });
    if (settled.outcome === 'opened') return 'checked';
    lastFolder = {
      name: state.name ?? state.root,
      path: state.root,
      problem: settled.outcome as StartProblem,
    };
    return 'closed';
  }

  /** Forget a folder whose check didn't open it; its lock is gone already. */
  async function closeChecked(state: OpenFolderState): Promise<void> {
    current = null;
    if (state.demo) await deps.demo.discard(state.root).catch(failed('demo discard'));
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

  /** What a fix needs, with the open it came from; null without the write lock. */
  function fixDeps(): Fixing | null {
    const entry = current;
    const opened = entry?.opened;
    if (!entry || opened?.lock.mode !== 'write') return null;
    const { lock, backups, history } = opened;
    return { platform, lock, repository: repositoryOf(entry, opened), backups, history, opened };
  }

  /** The open folder as the services that edit one file need it. */
  const editTarget = (): ProfileTarget | null => {
    const opened = current?.opened;
    if (!current || !opened) return null;
    return {
      repository: repositoryOf(current, opened),
      history: opened.history,
      writable: opened.lock.mode === 'write',
    };
  };
  const criteria = createCriteriaService({ target: editTarget, queue: serial });
  const writingStyle = createWritingStyleService({ target: editTarget, queue: serial });
  const profile = createProfileService({
    platform,
    target: editTarget,
    queue: serial,
    onError: failed('profile change listener'),
  });

  /** Run a repair action on the issue with `id`, in the queue. */
  const act = (
    id: string,
    action: RepairAction,
    run: (issue: Found, deps: Fixing | null) => Promise<RepairOutcome>,
  ) =>
    serial(async () => {
      const issue = issueFor(id, action);
      if (typeof issue === 'string') return repairResult(issue);
      return repairResult(await run(issue, fixDeps()));
    });

  const recheckOutcome = async (outcome: RepairOutcome): Promise<RepairOutcome> =>
    (await recheck()) === 'closed' ? 'closed' : outcome;

  /** A fix's answer; written or stale, the folder is checked again. */
  async function afterFix(result: FixResult): Promise<RepairOutcome> {
    log(`repair: ${result.outcome}`);
    if (result.outcome === 'no-source' || result.outcome === 'blocked') return result.outcome;
    return recheckOutcome(result.outcome);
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
      if (current?.state.root === root) {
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

    takeOver: (target) =>
      serial(async () => {
        if (target === 'open') {
          if (current?.opened?.lock.mode !== 'read-only') return { outcome: 'nothing-to-do' };
          return takeOverLock(current.state.root, current.opened.lock, current.state.demo);
        }
        if (pending?.kind !== 'take-over') return { outcome: 'nothing-to-do' };
        return takeOverLock(pending.root, pending.lock, false);
      }),

    close: () =>
      serial(async () => {
        pending = null;
        await closeCurrent();
      }),

    known: () =>
      serial(async () => {
        // An open returns before it is recorded: the list it leads to must hold the folder.
        await current?.recorded;
        return deps.config.folders().map((folder) => ({
          path: folder.path,
          name: folder.displayName,
          lastOpenedAt: folder.lastOpenedAt,
          accent: deps.config.accentFor(folder.path),
          open: current?.state.root === folder.path,
        }));
      }),

    switchTo: (path) =>
      serial(async () => {
        if (!deps.config.folders().some((folder) => folder.path === path)) {
          return { outcome: 'not-known' };
        }
        // Its own lock would make it read-only: it is open already.
        if (current?.state.root === path) {
          return { outcome: 'opened', state: current.state, warnings: [] };
        }
        return openAt(path);
      }),

    forget: (path) =>
      serial(async () => {
        if (current?.state.root === path) return 'is-open';
        const removed = await deps.config.remove(path);
        log(`workspace forgotten: ${String(removed)}`);
        return removed ? 'forgotten' : 'not-known';
      }),

    show: async (path) => {
      // Not queued: it reads only the list, and the file manager may take its time.
      if (!deps.config.folders().some((folder) => folder.path === path)) return 'not-known';
      const shown = await deps.showFolder(path).catch((error: unknown) => {
        failed('show folder')(error);
        return false;
      });
      return shown ? 'shown' : 'show-failed';
    },

    dismissSyncNote: () =>
      serial(async () => {
        const entry = current;
        if (!entry?.state.syncNote) return;
        // Recorded in the background after the open: only a listed folder can be marked.
        await entry.background;
        await deps.config.markSyncNoteShown(entry.state.root).catch(failed('sync note'));
        entry.state = { ...entry.state, syncNote: null };
      }),

    onChange: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    profile,
    criteria,
    writingStyle,

    repair: {
      list: () => serial(() => Promise.resolve(repairList())),

      // `actionsFor` gates each action; the kind checks below only narrow the type.
      applyFix: (id) =>
        act(id, 'apply-fix', async (issue, fix) =>
          fix && isReferenceIssue(issue) ? afterFix(await applyFix(fix, issue)) : 'not-allowed',
        ),

      restoreSources: (id) =>
        serial(async () => {
          const issue = issueFor(id, 'restore');
          const fix = fixDeps();
          if (typeof issue === 'string' || !fix) return null;
          const sources =
            issue.kind === 'invalid-file'
              ? await pathRestoreSources(fix, issue.path)
              : isRestoreIssue(issue)
                ? await restoreSources(fix, issue)
                : null;
          return sources?.map(({ at, ...ref }) => ({ ...ref, at: at.toISOString() })) ?? null;
        }),

      restore: (id, source) =>
        act(id, 'restore', async (issue, fix) => {
          const options = source ? { source } : {};
          if (!fix) return 'not-allowed';
          if (issue.kind === 'invalid-file') {
            const quarantined = issue.quarantinedTo !== null;
            return afterFix(await restorePath(fix, issue.path, { quarantined, ...options }));
          }
          return isRestoreIssue(issue)
            ? afterFix(await applyFix(fix, issue, options))
            : 'not-allowed';
        }),

      revalidate: (id) =>
        act(id, 'revalidate', async (issue, fix) => {
          if (!fix || issue.kind !== 'invalid-file' || issue.quarantinedTo === null) {
            return recheckOutcome('checked');
          }
          const result = await putBack(
            {
              lock: fix.lock,
              history: fix.history,
              target: fix.opened.manifest.schemaVersion,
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
                const { kind, path, quarantinedTo } = issue;
                const updated = { ...result.failure, kind, path, quarantinedTo };
                current.findings = {
                  ...current.findings,
                  files: current.findings.files.map((file) => (file === issue ? updated : file)),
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
          if (typeof issue === 'string') return issue;
          if (!current?.opened) return 'not-found';
          const { root } = current.state;
          const path = await revealTarget(current.opened.lock.folder, issue, how);
          return path === null ? 'not-found' : { root, path };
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
