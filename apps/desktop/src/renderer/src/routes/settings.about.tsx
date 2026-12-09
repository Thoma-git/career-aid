import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Skeleton } from '@/components/ui/skeleton';
import { APP_NAME } from '@/lib/app-name';
import { trpc } from '@/trpc';

export const Route = createFileRoute('/settings/about')({ component: About });

function About() {
  const { t } = useTranslation();
  const info = useQuery({
    queryKey: ['system', 'info'],
    queryFn: () => trpc.system.info.query(),
    // The version doesn't change while the app runs.
    staleTime: Infinity,
  });
  return (
    <section aria-labelledby="settings-about" className="flex flex-col gap-3">
      <h2 id="settings-about" className="text-section-title">
        {APP_NAME}
      </h2>
      {info.isPending && <Skeleton className="h-5 w-32" />}
      {info.isError && <p className="text-muted-foreground">{t('about.unreadable')}</p>}
      {info.data && <p>{t('about.version', { version: info.data.version })}</p>}
    </section>
  );
}
