// The Repair Center procedures (decision 0043). Every input names an issue by the id `repair.list`
// gave, never a path; the session finds the file and checks the action is one the issue offers.
// Discarding takes `confirmed: true`, so the renderer must have asked first.
import {
  RepairList,
  RepairResult,
  RestoreSourceItem,
  type WorkspaceSession,
} from '@career-aid/core';
import { z } from 'zod';

import type { createTrpc } from './trpc';

/** Issue ids are built from data-folder paths (core's `issueId`): bounded, never empty. */
const issueId = z.string().min(1).max(4096);
const byId = z.strictObject({ id: issueId });
const name = z.string().min(1).max(256);

const source = z.union([
  z.strictObject({ kind: z.literal('backup'), name }),
  z.strictObject({ kind: z.literal('commit'), id: name }),
]);

export function repairRouter(
  { router, query, mutation }: ReturnType<typeof createTrpc>,
  session: WorkspaceSession,
) {
  const { repair } = session;
  return router({
    list: query({ input: z.void(), output: RepairList }, () => repair.list()),
    applyFix: mutation({ input: byId, output: RepairResult }, ({ input }) =>
      repair.applyFix(input.id),
    ),
    restoreSources: query(
      { input: byId, output: z.array(RestoreSourceItem).nullable() },
      ({ input }) => repair.restoreSources(input.id),
    ),
    restore: mutation(
      { input: z.strictObject({ id: issueId, source: source.optional() }), output: RepairResult },
      ({ input }) => repair.restore(input.id, input.source),
    ),
    revalidate: mutation({ input: byId, output: RepairResult }, ({ input }) =>
      repair.revalidate(input.id),
    ),
    revalidateAll: mutation({ input: z.void(), output: RepairResult }, () =>
      repair.revalidateAll(),
    ),
    discard: mutation(
      { input: z.strictObject({ id: issueId, confirmed: z.literal(true) }), output: RepairResult },
      ({ input }) => repair.discard(input.id),
    ),
    reveal: mutation(
      {
        input: z.strictObject({ id: issueId, how: z.enum(['open', 'show']) }),
        output: RepairResult,
      },
      ({ input }) => repair.reveal(input.id, input.how),
    ),
  });
}
