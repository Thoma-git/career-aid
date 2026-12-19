// The workspace procedures (decision 0041): the welcome screen's create, open, try the example
// data, recreate a manifest and take over, plus the session's state and close. The folder picker
// runs in the main process, so no input names a path. Outputs use core's own schemas.
import { ActionResult, SessionState, UiLanguage, type WorkspaceSession } from '@career-aid/core';
import { z } from 'zod';

import type { createTrpc } from './trpc';

const language = z.strictObject({ language: UiLanguage });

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
