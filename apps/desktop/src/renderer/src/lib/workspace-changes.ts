// The shell's side of the session's change signals (decision 0044): what a signal makes stale is
// fetched again, a workspace that closed (the folder gone, its check failed) leads to the welcome
// screen, and the page title, which Electron shows as the window title, names the workspace.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { trpc } from '@/trpc';

import { APP_NAME } from './app-name';
import { reportError } from './error-reporting';
import { staleAfter, workspaceName, workspaceStateQuery } from './workspace';

export function useWorkspaceChanges(): void {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { data: state } = useQuery(workspaceStateQuery);

  useEffect(() => {
    const subscription = trpc.workspace.changes.subscribe(undefined, {
      onData: ({ changed }) => {
        const keys = staleAfter(changed);
        if (keys === null) {
          void client.invalidateQueries();
          return;
        }
        for (const queryKey of keys) void client.invalidateQueries({ queryKey });
      },
      onError: (error) => {
        reportError('subscription', error);
      },
    });
    return () => {
      subscription.unsubscribe();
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
