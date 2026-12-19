// The workspace procedures (decision 0041): the welcome screen's create, open, try the example
// data, recreate a manifest and take over, plus the session's state and close. The folder picker
// runs in the main process, so no input names a path.
import { LockFile, type WorkspaceSession } from '@career-aid/core';
import { z } from 'zod';

import type { createTrpc } from './trpc';

const language = z.strictObject({ language: z.enum(['de', 'en']) });

const LockHeld = z.strictObject({
  kind: z.enum(['held-here', 'held-elsewhere']),
  holder: LockFile,
});

const ReadOnlyReason = z.union([
  LockHeld,
  z.strictObject({ kind: z.literal('newer-schema'), found: z.int(), supported: z.int() }),
]);

const OpenFolderState = z.strictObject({
  status: z.literal('open'),
  root: z.string(),
  name: z.string().nullable(),
  demo: z.boolean(),
  readOnly: ReadOnlyReason.nullable(),
  issues: z.strictObject({ files: z.int(), references: z.int(), conflicts: z.int() }),
});

const SessionState = z.union([
  z.strictObject({
    status: z.literal('none'),
    lastFolder: z
      .strictObject({
        name: z.string(),
        path: z.string(),
        problem: z.enum([
          'not-a-data-folder',
          'manifest-missing',
          'manifest-invalid',
          'locked-needs-migration',
          'failed',
        ]),
      })
      .nullable(),
  }),
  OpenFolderState,
]);

const ActionResult = z.union([
  z.strictObject({ outcome: z.literal('cancelled') }),
  z.strictObject({
    outcome: z.literal('refused'),
    code: z.enum(['inside-app', 'not-empty', 'already-data-folder', 'not-a-directory', 'locked']),
    path: z.string(),
  }),
  z.strictObject({
    outcome: z.enum(['not-a-data-folder', 'manifest-missing', 'manifest-invalid']),
    path: z.string(),
  }),
  z.strictObject({
    outcome: z.literal('locked-needs-migration'),
    path: z.string(),
    reason: LockHeld,
    found: z.int(),
    supported: z.int(),
  }),
  z.strictObject({ outcome: z.literal('still-locked'), reason: LockHeld }),
  z.strictObject({ outcome: z.literal('nothing-to-do') }),
  z.strictObject({
    outcome: z.literal('opened'),
    state: OpenFolderState,
    warnings: z.array(z.literal('git-remote')),
  }),
]);

export function workspaceRouter(
  { router, query, mutation }: ReturnType<typeof createTrpc>,
  session: WorkspaceSession,
) {
  return router({
    state: query({ input: z.void(), output: SessionState }, () => session.state()),
    create: mutation({ input: language, output: ActionResult }, ({ input }) =>
      session.create(input.language),
    ),
    open: mutation({ input: z.void(), output: ActionResult }, () => session.open()),
    openDemo: mutation({ input: z.void(), output: ActionResult }, () => session.openDemo()),
    recreateManifest: mutation({ input: language, output: ActionResult }, ({ input }) =>
      session.recreateManifest(input.language),
    ),
    takeOver: mutation({ input: z.void(), output: ActionResult }, () => session.takeOver()),
    close: mutation({ input: z.void(), output: z.void() }, () => session.close()),
  });
}
