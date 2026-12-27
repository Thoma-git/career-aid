// The open data folder as the renderer sees it (decisions 0041, 0044): the session's state and the
// known workspaces, what the welcome screen, the switcher and the status banner make of the
// session's results, and what a change signal makes stale.
import type {
  KnownWorkspace,
  OpenFolderState,
  ReadOnlyReason,
  SessionState,
  SwitchResult,
  SyncService,
  WorkspaceAccent,
  WorkspaceChange,
} from '@career-aid/core';
import { type QueryClient, type QueryKey, queryOptions } from '@tanstack/react-query';

import { trpc } from '@/trpc';

import { getLanguage } from './language';
import { issueTotal } from './repair';

export const workspaceStateQuery = queryOptions({
  queryKey: ['workspace', 'state'],
  queryFn: (): Promise<SessionState> => trpc.workspace.state.query(),
  // Only the app changes it: every change below writes the new state into the cache, and the
  // session's change signals (the watcher) mark it stale.
  staleTime: Infinity,
});

export const knownWorkspacesQuery = queryOptions({
  queryKey: ['workspace', 'known'],
  queryFn: (): Promise<KnownWorkspace[]> => trpc.workspace.known.query(),
  // Only opens and forgets change it, and each marks it stale.
  staleTime: Infinity,
});

/** What the welcome screen and the shell can ask of the session. */
export type WorkspaceAction =
  | { kind: 'switch'; workspace: KnownWorkspace }
  | { kind: 'open' | 'openDemo' | 'create' | 'recreateManifest' | 'takeOver' };

export function runWorkspaceAction(action: WorkspaceAction): Promise<SwitchResult> {
  switch (action.kind) {
    case 'switch':
      return trpc.workspace.switchTo.mutate({ path: action.workspace.path });
    case 'create':
      return trpc.workspace.create.mutate({ language: getLanguage() });
    case 'recreateManifest':
      return trpc.workspace.recreateManifest.mutate({ language: getLanguage() });
    case 'takeOver':
      // Offered by the notice of an open that didn't work; the open folder's banner asks itself.
      return trpc.workspace.takeOver.mutate({ target: 'offered' });
    case 'open':
    case 'openDemo':
      return trpc.workspace[action.kind].mutate();
  }
}

/** Queries about the app, not the open folder: they survive a change of folder. */
const APP_QUERIES = new Set(['workspace', 'system']);

/** Where an opened folder leads: the Repair Center while anything needs a look, otherwise Home. */
export function pageAfterOpen(state: OpenFolderState): '/' | '/repair' {
  return issueTotal(state) > 0 ? '/repair' : '/';
}

/**
 * Keeps the cache in step with an action's result. A folder that opened in place of another (or
 * after none) drops the cached data of the one before, so no page shows it under the new name.
 */
export async function applyResult(client: QueryClient, result: SwitchResult): Promise<void> {
  if (result.outcome === 'opened') {
    const before = client.getQueryData(workspaceStateQuery.queryKey);
    if (before?.status !== 'open' || before.root !== result.state.root) {
      client.removeQueries({
        predicate: ({ queryKey }) => !APP_QUERIES.has(String(queryKey[0])),
      });
    }
    client.setQueryData(workspaceStateQuery.queryKey, result.state);
    // Its last-opened time and the open mark changed; nothing waits for the list.
    void client.invalidateQueries({ queryKey: knownWorkspacesQuery.queryKey });
  } else if (result.outcome === 'not-known') {
    // The list changed elsewhere: show the one there is now.
    await client.invalidateQueries({ queryKey: knownWorkspacesQuery.queryKey });
  } else if (result.outcome === 'still-locked' || result.outcome === 'nothing-to-do') {
    // The folder that was open stays open, perhaps with a new reason: ask again.
    await client.invalidateQueries({ queryKey: workspaceStateQuery.queryKey });
  }
}

/** The query keys a change signal makes stale; null for every query (the data changed). */
export function staleAfter(changed: WorkspaceChange['changed']): QueryKey[] | null {
  switch (changed) {
    case 'state':
      // A check or a close; the known list changes only with opens and forgets.
      return [workspaceStateQuery.queryKey];
    case 'issues':
      // The state holds the issue counts the sidebar shows; the file may be the profile's or the criteria's.
      return [workspaceStateQuery.queryKey, ['repair'], ['profile'], ['criteria']];
    case 'data':
      return null;
  }
}

/** The name the switcher and the window title show: the manifest's, or else the folder's. */
export function workspaceName(state: OpenFolderState): string {
  return state.name ?? state.root.split(/[/\\]/).findLast(Boolean) ?? state.root;
}

/** `text` cut to `max` characters by an ellipsis in the middle, so both ends of a path stay. */
export function middleTruncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = Math.ceil((max - 1) / 2);
  const tail = max - 1 - head;
  return `${text.slice(0, head)}…${text.slice(text.length - tail)}`;
}

/** The fill class of each accent stripe colour, written out so Tailwind finds them. */
export const ACCENT_FILL: Record<WorkspaceAccent, string> = {
  indigo: 'bg-workspace-indigo',
  teal: 'bg-workspace-teal',
  graphite: 'bg-workspace-graphite',
  plum: 'bg-workspace-plum',
  ochre: 'bg-workspace-ochre',
  rose: 'bg-workspace-rose',
  sky: 'bg-workspace-sky',
  olive: 'bg-workspace-olive',
};

/** The sync services' own names, the same in every language. */
export const SYNC_SERVICE_NAMES: Record<SyncService, string> = {
  icloud: 'iCloud Drive',
  dropbox: 'Dropbox',
  onedrive: 'OneDrive',
  'google-drive': 'Google Drive',
};

/** What the one banner at the top of the shell is about (IA §5): read-only, demo, sync note. */
export type Banner = ReadOnlyReason | { kind: 'demo' } | { kind: 'sync'; service: SyncService };

export function bannerFor(state: SessionState | undefined): Banner | null {
  if (state?.status !== 'open') return null;
  if (state.readOnly) return state.readOnly;
  if (state.demo) return { kind: 'demo' };
  return state.syncNote ? { kind: 'sync', service: state.syncNote } : null;
}
