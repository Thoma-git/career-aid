// The root route: every page inside the shell. Welcome and onboarding (outside it) arrive in M1/M2.
import { createRootRoute, Link, Outlet, useLocation } from '@tanstack/react-router';
import { CompassIcon } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';

import { AppShell } from '@/components/app/app-shell';
import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';

// Dev builds only (decision 0023): /dev/kitchen-sink is answered here, not by a route file, so the
// route tree is the same in every build and the constant condition drops the chunk from releases.
const KitchenSink = import.meta.env.DEV ? lazy(() => import('@/dev/kitchen-sink')) : null;

export const Route = createRootRoute({
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
  notFoundComponent: NotFound,
});

function NotFound() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  if (KitchenSink && pathname === '/dev/kitchen-sink') {
    return (
      <Suspense>
        <KitchenSink />
      </Suspense>
    );
  }
  return (
    <>
      <PageHeader title={t('notFound.heading')} />
      <EmptyState
        icon={CompassIcon}
        title={t('notFound.title')}
        description={t('notFound.description')}
        action={<Button render={<Link to="/" />}>{t('notFound.action')}</Button>}
      />
    </>
  );
}
