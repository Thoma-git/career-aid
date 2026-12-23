// The one banner at the top of the main area (IA §5, components.md `StatusBanner`): read-only
// first, then demo data, then the one-time sync note. One sentence and at most one action.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { CloudIcon, FlaskConicalIcon, LockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ActionButton, type NoticeAction } from './action-button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  applyResult,
  type Banner,
  bannerFor,
  pageAfterOpen,
  SYNC_SERVICE_NAMES,
  workspaceStateQuery,
} from '@/lib/workspace';
import { trpc } from '@/trpc';
import { cn } from 'cn';

export function StatusBanner() {
  const { data } = useQuery(workspaceStateQuery);
  const banner = bannerFor(data);
  if (!banner) return null;
  return <BannerAlert banner={banner} />;
}

function BannerAlert({ banner }: { banner: Banner }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();

  const takeOver = useMutation({
    mutationKey: ['workspace', 'takeOver'],
    mutationFn: () => trpc.workspace.takeOver.mutate({ target: 'open' }),
    onSuccess: async (result) => {
      await applyResult(client, result);
      // Opened in full: its files may need the Repair Center, like any other open.
      if (result.outcome === 'opened') await navigate({ to: pageAfterOpen(result.state) });
    },
  });
  const stillLocked = takeOver.data?.outcome === 'still-locked';
  const leaveDemo = useMutation({
    mutationKey: ['workspace', 'close'],
    mutationFn: () => trpc.workspace.close.mutate(),
    onSuccess: async () => {
      client.setQueryData(workspaceStateQuery.queryKey, { status: 'none', lastFolder: null });
      await navigate({ to: '/welcome' });
    },
  });
  const dismissSync = useMutation({
    mutationKey: ['workspace', 'dismissSyncNote'],
    mutationFn: () => trpc.workspace.dismissSyncNote.mutate(),
    onSuccess: () => client.invalidateQueries({ queryKey: workspaceStateQuery.queryKey }),
  });
  const failed = takeOver.isError || leaveDemo.isError || dismissSync.isError;

  const readOnly = banner.kind !== 'demo' && banner.kind !== 'sync';
  const Icon = readOnly ? LockIcon : banner.kind === 'sync' ? CloudIcon : FlaskConicalIcon;
  const takeOverAction: NoticeAction = {
    label: t('banner.takeOver'),
    run: () => {
      takeOver.mutate();
    },
    busy: takeOver.isPending,
  };
  let text: string;
  let action: NoticeAction | null = null;
  switch (banner.kind) {
    case 'held-elsewhere':
      text = t('banner.heldElsewhere', { host: banner.holder.hostname });
      action = takeOverAction;
      break;
    case 'held-here':
      text = t('banner.heldHere');
      action = takeOverAction;
      break;
    case 'newer-schema':
      text = t('banner.newerSchema');
      break;
    case 'demo':
      text = t('banner.demo');
      action = {
        label: t('banner.createOwn'),
        run: () => {
          leaveDemo.mutate();
        },
        busy: leaveDemo.isPending,
      };
      break;
    case 'sync':
      text = t('banner.sync', { service: SYNC_SERVICE_NAMES[banner.service] });
      action = {
        label: t('banner.dismissSync'),
        run: () => {
          dismissSync.mutate();
        },
        busy: dismissSync.isPending,
      };
      break;
  }

  return (
    <Alert
      role="status"
      className={cn(
        'flex items-center gap-3 px-4 py-2.5',
        readOnly
          ? 'border-feedback-warning-border bg-feedback-warning-bg text-feedback-warning-fg'
          : 'border-feedback-dismiss-border bg-feedback-dismiss-bg text-feedback-dismiss-fg',
      )}
    >
      <Icon aria-hidden className="size-4 flex-none" />
      <AlertDescription className="flex-1 text-current">
        {text}
        {stillLocked && <span className="block">{t('banner.stillLocked')}</span>}
        {failed && <span className="block">{t('workspace.failed')}</span>}
      </AlertDescription>
      {action && <ActionButton action={action} />}
    </Alert>
  );
}
