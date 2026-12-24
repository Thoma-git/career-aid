// The master profile procedures (spec §6, decision 0045). An edit is one typed operation; its schema
// is core's `ProfileEdit`, so every item is checked against its section before the session sees it.
import {
  ProfileEdit,
  ProfileEditResult,
  ProfileReadResult,
  type WorkspaceSession,
} from '@career-aid/core';
import { z } from 'zod';

import type { createTrpc } from './trpc';

export function profileRouter(
  { router, query, mutation }: ReturnType<typeof createTrpc>,
  session: WorkspaceSession,
) {
  const { profile } = session;
  return router({
    get: query({ input: z.void(), output: ProfileReadResult }, () => profile.get()),
    edit: mutation({ input: ProfileEdit, output: ProfileEditResult }, ({ input }) =>
      profile.edit(input),
    ),
  });
}
