// The one banner at the top of the main area (IA §5, components.md `StatusBanner`): read-only
// first, then demo data. One sentence and at most one action.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { FlaskConicalIcon, LockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { applyResult, type Banner, bannerFor, workspaceStateQuery } from '@/lib/workspace';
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
    mutationFn: () => trpc.workspace.takeOver.mutate(),
    onSuccess: (result) => applyResult(client, result),
  });
  const leaveDemo = useMutation({
    mutationKey: ['workspace', 'close'],
    mutationFn: () => trpc.workspace.close.mutate(),
    onSuccess: async () => {
      client.setQueryData(workspaceStateQuery.queryKey, { status: 'none', lastFolder: null });
      await navigate({ to: '/welcome' });
    },
  });
  const failed = takeOver.isError || leaveDemo.isError;

  const readOnly = banner.kind !== 'demo';
  const Icon = readOnly ? LockIcon : FlaskConicalIcon;
  let text: string;
  let action: React.ReactNode = null;
  if (banner.kind === 'held') {
    text = banner.elsewhere
      ? t('banner.heldElsewhere', { host: banner.host })
      : t('banner.heldHere');
    action = (
      <Button
        size="sm"
        variant="outline"
        focusableWhenDisabled
        disabled={takeOver.isPending}
        onClick={() => {
          takeOver.mutate();
        }}
      >
        {t('banner.takeOver')}
      </Button>
    );
  } else if (banner.kind === 'newer-schema') {
    text = t('banner.newerSchema');
  } else {
    text = t('banner.demo');
    action = (
      <Button
        size="sm"
        variant="outline"
        focusableWhenDisabled
        disabled={leaveDemo.isPending}
        onClick={() => {
          leaveDemo.mutate();
        }}
      >
        {t('banner.createOwn')}
      </Button>
    );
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
        {failed && <span className="block">{t('workspace.failed')}</span>}
      </AlertDescription>
      {action}
    </Alert>
  );
}
