// What the workspace session reports (decision 0041), as Zod schemas: the IPC procedures check
// their outputs against the same schemas the session's types come from.
import { z } from 'zod';

import { LockHeldReason, ReadOnlyReason } from '../platform/lock';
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
