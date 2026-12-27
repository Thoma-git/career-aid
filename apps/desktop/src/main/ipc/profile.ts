// The master profile procedures (spec §6, decision 0045), the criteria and the writing style (0048). An edit is one typed operation; its schema
// is core's `ProfileEdit`, so every item is checked against its section before the session sees it.
import {
  Criteria,
  CriteriaReadResult,
  CriteriaSaveResult,
  ProfileEdit,
  ProfileEditResult,
  ProfileReadResult,
  type WorkspaceSession,
  WritingStyleEdit,
  WritingStyleReadResult,
  WritingStyleSaveResult,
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

type Trpc = ReturnType<typeof createTrpc>;

export function criteriaRouter({ router, query, mutation }: Trpc, session: WorkspaceSession) {
  const { criteria } = session;
  return router({
    get: query({ input: z.void(), output: CriteriaReadResult }, () => criteria.get()),
    save: mutation({ input: Criteria, output: CriteriaSaveResult }, ({ input }) =>
      criteria.save(input),
    ),
  });
}

export function writingStyleRouter({ router, query, mutation }: Trpc, session: WorkspaceSession) {
  const { writingStyle } = session;
  return router({
    get: query({ input: z.void(), output: WritingStyleReadResult }, () => writingStyle.get()),
    save: mutation({ input: WritingStyleEdit, output: WritingStyleSaveResult }, ({ input }) =>
      writingStyle.save(input),
    ),
  });
}
