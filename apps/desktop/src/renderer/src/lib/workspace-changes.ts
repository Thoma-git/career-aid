// The shell's side of the session's change signals (decision 0044): what a signal makes stale is
// fetched again, a workspace that closed (the folder gone, its check failed) leads to the welcome
// screen, and the page title, which Electron shows as the window title, names the workspace.
import type { WorkspaceChange } from '@career-aid/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { trpc } from '@/trpc';

import { APP_NAME } from './app-name';
import { reportError } from './error-reporting';
import { staleAfter, workspaceName, workspaceStateQuery } from './workspace';

/** How long signals gather before the refetch. */
const BATCH_MS = 50;

export function useWorkspaceChanges(): void {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { data: state } = useQuery(workspaceStateQuery);

  useEffect(() => {
    // One event sends several signals in a row: refetch once for all of them.
    const waiting = new Set<WorkspaceChange['changed']>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      const stale = [...waiting].map(staleAfter);
      waiting.clear();
      if (stale.includes(null)) {
        void client.invalidateQueries();
        return;
      }
      // Each key once, when two signals name the same query.
      const keys = new Map(
        stale.flatMap((list) => list ?? []).map((key) => [JSON.stringify(key), key]),
      );
      for (const queryKey of keys.values()) void client.invalidateQueries({ queryKey });
    };
    const subscription = trpc.workspace.changes.subscribe(undefined, {
      onData: ({ changed }) => {
        timer ??= setTimeout(flush, BATCH_MS);
        waiting.add(changed);
      },
      onError: (error) => {
        reportError('subscription', error);
      },
    });
    return () => {
      subscription.unsubscribe();
      clearTimeout(timer);
    };
  }, [client]);

  useEffect(() => {
    if (state?.status === 'none') void navigate({ to: '/welcome', replace: true });
  }, [state?.status, navigate]);

  const name = state?.status === 'open' ? workspaceName(state) : null;
  useEffect(() => {
    if (name === null) return;
    document.title = t('workspace.windowTitle', { name, app: APP_NAME });
    return () => {
      document.title = APP_NAME;
    };
  }, [name, t]);
}
