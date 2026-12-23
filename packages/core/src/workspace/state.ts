// What the workspace session reports (decision 0041), as Zod schemas: the IPC procedures check
// their outputs against the same schemas the session's types come from.
import { z } from 'zod';

import { WorkspaceAccent } from '../app-config/app-config';
import { LockHeldReason, ReadOnlyReason } from '../platform/lock';
import { SYNC_SERVICES } from '../platform/sync';
import { CREATE_FOLDER_ERROR_CODES, CREATE_WARNINGS } from '../repository/create';
import { Lang } from '../schema/shared';

/** The app's UI languages (decision 0024): the same two as the data's. */
export const UiLanguage = Lang;
export type UiLanguage = z.infer<typeof UiLanguage>;

export const IssueCounts = z.strictObject({
  files: z.int(),
  references: z.int(),
  conflicts: z.int(),
});
export type IssueCounts = z.infer<typeof IssueCounts>;

export const OpenFolderState = z.strictObject({
  status: z.literal('open'),
  root: z.string(),
  /** The manifest's `profileName`; null for a newer folder whose manifest doesn't say. */
  name: z.string().nullable(),
  demo: z.boolean(),
  /** Why it opened read-only; null when the app can write. */
  readOnly: ReadOnlyReason.nullable(),
  issues: IssueCounts,
  /** Its accent stripe colour (decision 0044); always graphite for the demo. */
  accent: WorkspaceAccent,
  /** The sync service to show the one-time note for, until dismissed; null for none. */
  syncNote: z.enum(SYNC_SERVICES).nullable(),
});
export type OpenFolderState = z.infer<typeof OpenFolderState>;

/** Why the last folder didn't open at start. */
export const START_PROBLEMS = [
  'not-a-data-folder',
  'manifest-missing',
  'manifest-invalid',
  'locked-needs-migration',
  'failed',
] as const;
export type StartProblem = (typeof START_PROBLEMS)[number];

export const SessionState = z.union([
  z.strictObject({
    status: z.literal('none'),
    /** The folder opened last, if reopening it at start didn't work. */
    lastFolder: z
      .strictObject({ name: z.string(), path: z.string(), problem: z.enum(START_PROBLEMS) })
      .nullable(),
  }),
  OpenFolderState,
]);
export type SessionState = z.infer<typeof SessionState>;

export const ActionResult = z.union([
  z.strictObject({ outcome: z.literal('cancelled') }),
  /** Create refused the picked folder (spec §4): say why under the choice. */
  z.strictObject({
    outcome: z.literal('refused'),
    code: z.enum(CREATE_FOLDER_ERROR_CODES),
    path: z.string(),
  }),
  z.strictObject({ outcome: z.literal('not-a-data-folder'), path: z.string() }),
  /** Offer `recreateManifest()`. */
  z.strictObject({
    outcome: z.enum(['manifest-missing', 'manifest-invalid']),
    path: z.string(),
  }),
  /** Offer `takeOver()`: the folder needs a migration, and another process holds the lock. */
  z.strictObject({
    outcome: z.literal('locked-needs-migration'),
    path: z.string(),
    reason: LockHeldReason,
    found: z.int(),
    supported: z.int(),
  }),
  /** `takeOver()` found the lock changed since it was shown: still held, with the new holder. */
  z.strictObject({ outcome: z.literal('still-locked'), reason: LockHeldReason }),
  /**
   * `recreateManifest()` found another process holding the folder's lock: there is no take-over
   * to offer, so the person closes it there and opens it again.
   */
  z.strictObject({ outcome: z.literal('in-use'), reason: LockHeldReason }),
  /** `recreateManifest()` or `takeOver()` with nothing to act on. */
  z.strictObject({ outcome: z.literal('nothing-to-do') }),
  z.strictObject({
    outcome: z.literal('opened'),
    state: OpenFolderState,
    warnings: z.array(z.enum(CREATE_WARNINGS)),
  }),
]);
export type ActionResult = z.infer<typeof ActionResult>;

// Workspaces (spec §15 "Multiple profiles", decision 0044).

/** `switchTo()`: an open's outcome, or `not-known` for a path the app config doesn't list. */
export const SwitchResult = z.union([
  ActionResult,
  z.strictObject({ outcome: z.literal('not-known') }),
]);
export type SwitchResult = z.infer<typeof SwitchResult>;

/** A data folder the app config lists, for the switcher and Settings → Workspaces. */
export const KnownWorkspace = z.strictObject({
  path: z.string(),
  /** The manifest's `profileName` when it was last opened. */
  name: z.string(),
  /** ISO 8601. */
  lastOpenedAt: z.string(),
  accent: WorkspaceAccent,
  /** The folder the session has open now. */
  open: z.boolean(),
});
export type KnownWorkspace = z.infer<typeof KnownWorkspace>;

/** `forget()`: removed from the list (files untouched), not listed, or the open folder (refused). */
export const ForgetOutcome = z.enum(['forgotten', 'not-known', 'is-open']);
export type ForgetOutcome = z.infer<typeof ForgetOutcome>;

/** Which lock `takeOver()` takes: the open read-only folder's, or the one a failed open offered. */
export const TakeOverTarget = z.enum(['open', 'offered']);
export type TakeOverTarget = z.infer<typeof TakeOverTarget>;

/** `show()`: opened in the file manager, the system couldn't, or not listed. */
export const ShowOutcome = z.enum(['shown', 'show-failed', 'not-known']);
export type ShowOutcome = z.infer<typeof ShowOutcome>;

/**
 * Something changed without the renderer asking (the watcher, a check it started): the session
 * state, the Repair Center's list, or the data the index holds. A signal only, never content.
 */
export const WorkspaceChange = z.strictObject({ changed: z.enum(['state', 'issues', 'data']) });
export type WorkspaceChange = z.infer<typeof WorkspaceChange>;

// The Repair Center (spec §4 "Validation on open", decision 0043).

/** What the Repair Center may do with an issue that changes nothing on disk: all a read-only folder allows. */
export const READ_ONLY_ACTIONS = ['open', 'show', 'revalidate'] as const;
/** What the Repair Center may do with an issue. */
export const REPAIR_ACTIONS = [...READ_ONLY_ACTIONS, 'apply-fix', 'restore', 'discard'] as const;
export type RepairAction = (typeof REPAIR_ACTIONS)[number];

/** Open a file in the system's editor, or show it in the file manager. */
export const RevealHow = z.enum(['open', 'show']);
export type RevealHow = z.infer<typeof RevealHow>;

const RepairBase = {
  /** Names the issue in every `repair.*` call; built from what was found, never a counter. */
  id: z.string(),
  /** The file the issue is about, relative to the data folder. */
  path: z.string(),
  actions: z.array(z.enum(REPAIR_ACTIONS)),
};

const FieldIssue = z.strictObject({
  /** The field, as keys and list positions. */
  path: z.array(z.union([z.string(), z.int()])),
  code: z.string(),
});

const ProfileRef = z.strictObject({ section: z.int(), item: z.int(), itemId: z.string() });

/** Where in a CV variant a dangling reference sits (core's `VariantRef`). */
export const VariantRefSchema = z.union([
  z.strictObject({ field: z.enum(['headlineId', 'summaryId']), id: z.string() }),
  ProfileRef.extend({ field: z.literal('item') }),
  ProfileRef.extend({ field: z.enum(['bullet', 'override-bullet']), bulletId: z.string() }),
]);

export const RepairIssue = z.discriminatedUnion('kind', [
  z.strictObject({
    ...RepairBase,
    kind: z.literal('invalid-file'),
    /** `parse`: not UTF-8, or not valid YAML or JSON. `schema`: valid, but the wrong shape. */
    error: z.enum(['parse', 'schema']),
    line: z.int().nullable(),
    fields: z.array(FieldIssue),
    /** Where the file now is in `.quarantine/`; null when it stayed in place. */
    quarantinedTo: z.string().nullable(),
  }),
  z.strictObject({ ...RepairBase, kind: z.literal('missing-job'), jobId: z.string() }),
  z.strictObject({ ...RepairBase, kind: z.literal('missing-profile-item'), ref: VariantRefSchema }),
  z.strictObject({
    ...RepairBase,
    kind: z.enum(['snapshot-file-missing', 'snapshot-file-changed']),
    application: z.string(),
  }),
  z.strictObject({
    ...RepairBase,
    kind: z.literal('id-mismatch'),
    /** The id the file holds, and the folder's (or file name's) id the fix writes. */
    fileId: z.string(),
    folderId: z.string(),
  }),
  /** `path` is the copy; `original` the data file it is a copy of. */
  z.strictObject({ ...RepairBase, kind: z.literal('conflict-copy'), original: z.string() }),
]);
export type RepairIssue = z.infer<typeof RepairIssue>;

export const RepairList = z.strictObject({
  issues: z.array(RepairIssue),
  /** Nothing can be written: only open, show and revalidate are offered. */
  readOnly: z.boolean(),
});
export type RepairList = z.infer<typeof RepairList>;

export const REPAIR_OUTCOMES = [
  /** The fix, restore or put-back was written, and the folder checked again. */
  'applied',
  /** The folder was checked again. */
  'checked',
  /** The issue no longer holds as it was found: the folder was checked again. */
  'stale',
  /** No backup or commit holds the file (with the recorded hash). */
  'no-source',
  /** A folder or link is where the file would go; the person moves it. */
  'blocked',
  /** The quarantined copy still fails: the issue now says how. */
  'still-invalid',
  /** Discarded: hidden, or a conflict copy moved to the quarantine. */
  'discarded',
  /** Opened in the system editor or shown in the file manager. */
  'revealed',
  /** The system couldn't open or show the file. */
  'reveal-failed',
  /** No issue has this id (the list changed): show the list returned. */
  'not-found',
  /** The action isn't one this issue offers. */
  'not-allowed',
  /** Checked again, the folder no longer opens: it was closed, and the session state says why. */
  'closed',
] as const;
export type RepairOutcome = (typeof REPAIR_OUTCOMES)[number];

export const RepairResult = z.strictObject({
  outcome: z.enum(REPAIR_OUTCOMES),
  list: RepairList,
});
export type RepairResult = z.infer<typeof RepairResult>;

const sourceName = z.string().min(1).max(256);
const BackupRef = z.strictObject({ kind: z.literal('backup'), name: sourceName });
const CommitRef = z.strictObject({ kind: z.literal('commit'), id: sourceName });

/** Names a restore source: a zip in `.backups/` or a version-history commit (core's `RestoreSourceRef`). */
export const RestoreSourceRefSchema = z.union([BackupRef, CommitRef]);

/** A backup or commit holding a file, newest first; `at` is ISO 8601. */
export const RestoreSourceItem = z.union([
  BackupRef.extend({ at: z.string() }),
  CommitRef.extend({ at: z.string() }),
]);
export type RestoreSourceItem = z.infer<typeof RestoreSourceItem>;
