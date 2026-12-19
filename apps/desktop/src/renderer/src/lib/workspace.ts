// The open data folder as the renderer sees it (decision 0041): one query for the session's
// state, and what the welcome screen and the status banner make of the session's results.
import type { ActionResult, OpenFolderState, ReadOnlyReason, SessionState } from '@career-aid/core';
import { queryOptions, type QueryClient } from '@tanstack/react-query';

import { trpc } from '@/trpc';

export const workspaceStateQuery = queryOptions({
  queryKey: ['workspace', 'state'],
  queryFn: (): Promise<SessionState> => trpc.workspace.state.query(),
  // Only the app changes it, and every change below writes the new state into the cache.
  staleTime: Infinity,
});

/** Where an opened folder leads: the Repair Center while anything needs a look, otherwise Home. */
export function pageAfterOpen(state: OpenFolderState): '/' | '/repair' {
  const { files, references, conflicts } = state.issues;
  return files + references + conflicts > 0 ? '/repair' : '/';
}

/** Keeps the session's state in the cache in step with an action's result. */
export async function applyResult(client: QueryClient, result: ActionResult): Promise<void> {
  if (result.outcome === 'opened') {
    client.setQueryData(workspaceStateQuery.queryKey, result.state);
  } else if (result.outcome === 'still-locked' || result.outcome === 'nothing-to-do') {
    // The folder that was open stays open, perhaps with a new reason: ask again.
    await client.invalidateQueries({ queryKey: workspaceStateQuery.queryKey });
  }
}

/** The one banner at the top of the shell (IA §5): read-only before demo. */
export type Banner =
  { kind: 'held'; elsewhere: boolean; host: string } | { kind: 'newer-schema' } | { kind: 'demo' };

export function bannerFor(state: SessionState | undefined): Banner | null {
  if (state?.status !== 'open') return null;
  if (state.readOnly) return readOnlyBanner(state.readOnly);
  return state.demo ? { kind: 'demo' } : null;
}

function readOnlyBanner(reason: ReadOnlyReason): Banner {
  if (reason.kind === 'newer-schema') return { kind: 'newer-schema' };
  return {
    kind: 'held',
    elsewhere: reason.kind === 'held-elsewhere',
    host: reason.holder.hostname,
  };
}
