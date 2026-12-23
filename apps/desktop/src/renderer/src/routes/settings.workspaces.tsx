// Settings → Workspaces (IA §3, spec §15, decision 0044), minimal for now: the known workspaces,
// each with Switch, Show in file manager and Forget (never its files; not the open one), and Open
// another folder… and Create a new workspace…. Choosing a workspace's colour comes later.
import type { KnownWorkspace, ShowOutcome } from '@career-aid/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { FolderOpenIcon, FolderPlusIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { useWorkspaceAction, useWorkspaceBusy } from '@/components/app/workspace-actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ACCENT_FILL, knownWorkspacesQuery } from '@/lib/workspace';
import { trpc } from '@/trpc';
import { cn } from 'cn';

export const Route = createFileRoute('/settings/workspaces')({ component: WorkspacesSettings });

function WorkspacesSettings() {
  const { t } = useTranslation();
  const runAction = useWorkspaceAction();
  const busy = useWorkspaceBusy();
  const known = useQuery(knownWorkspacesQuery);
  return (
    <section aria-labelledby="settings-workspaces" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="settings-workspaces" className="text-section-title">
          {t('workspaces.title')}
        </h2>
        <p className="text-muted-foreground">{t('workspaces.description')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          focusableWhenDisabled
          disabled={busy}
          onClick={() => {
            runAction({ kind: 'open' });
          }}
        >
          <FolderOpenIcon aria-hidden />
          {t('switcher.openAnother')}
        </Button>
        <Button
          variant="outline"
          focusableWhenDisabled
          disabled={busy}
          onClick={() => {
            runAction({ kind: 'create' });
          }}
        >
          <FolderPlusIcon aria-hidden />
          {t('switcher.create')}
        </Button>
      </div>
      {known.isPending && <Skeleton className="h-20 w-full" />}
      {known.isError && <p className="text-muted-foreground">{t('workspaces.unreadable')}</p>}
      {known.data?.length === 0 && <p className="text-muted-foreground">{t('workspaces.none')}</p>}
      {known.data && known.data.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label={t('workspaces.title')}>
          {known.data.map((workspace) => (
            <li key={workspace.path}>
              <WorkspaceRow workspace={workspace} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function WorkspaceRow({ workspace }: { workspace: KnownWorkspace }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const runAction = useWorkspaceAction();
  const busy = useWorkspaceBusy();
  const show = useMutation({
    mutationFn: () => trpc.workspace.show.mutate({ path: workspace.path }),
  });
  const forget = useMutation({
    mutationFn: () => trpc.workspace.forget.mutate({ path: workspace.path }),
    // Forgotten, already gone, or opened meanwhile: the list says which.
    onSettled: () => client.invalidateQueries({ queryKey: knownWorkspacesQuery.queryKey }),
  });
  // A path can hold spaces, which would split `aria-labelledby` into several ids.
  const titleId = useId();
  const feedback = show.isError || forget.isError ? 'failed' : showFeedback(show.data);

  return (
    <article
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={cn(
            'h-10 w-(--stroke-stripe-width) flex-none rounded-xs',
            ACCENT_FILL[workspace.accent],
          )}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 id={titleId} className="flex items-center gap-2 font-semibold">
            {workspace.name}
            {workspace.open && <Badge variant="secondary">{t('switcher.openNow')}</Badge>}
          </h3>
          <p className="break-all text-caption text-foreground-secondary">{workspace.path}</p>
          <p className="text-caption text-muted-foreground">
            {t('switcher.lastOpened', { date: new Date(workspace.lastOpenedAt) })}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {!workspace.open && (
          <Button
            size="sm"
            focusableWhenDisabled
            disabled={busy}
            onClick={() => {
              runAction({ kind: 'switch', workspace });
            }}
          >
            {t('workspaces.switch')}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          focusableWhenDisabled
          disabled={show.isPending}
          onClick={() => {
            show.mutate();
          }}
        >
          {t('workspaces.show')}
        </Button>
        {!workspace.open && (
          <Button
            size="sm"
            variant="ghost"
            focusableWhenDisabled
            disabled={forget.isPending || busy}
            onClick={() => {
              forget.mutate();
            }}
          >
            {t('workspaces.forget')}
          </Button>
        )}
      </div>
      {!workspace.open && (
        <p className="text-caption text-muted-foreground">{t('workspaces.forgetHint')}</p>
      )}
      {feedback && (
        <p role="status" className="text-caption text-feedback-warning-fg">
          {feedback === 'failed' ? t('workspace.failed') : t('workspaces.showFailed')}
        </p>
      )}
    </article>
  );
}

function showFeedback(outcome: ShowOutcome | undefined): 'show-failed' | null {
  return outcome === 'show-failed' || outcome === 'not-known' ? 'show-failed' : null;
}
