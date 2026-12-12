// The root route: every page inside the shell. Welcome and onboarding (outside it) arrive in M1/M2.
import {
  createRootRoute,
  type ErrorComponentProps,
  Link,
  Outlet,
  useLocation,
} from '@tanstack/react-router';
import { CompassIcon, TriangleAlertIcon } from 'lucide-react';
import { lazy, Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { AppShell } from '@/components/app/app-shell';
import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { reportError } from '@/lib/error-reporting';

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
  // Inside the shell, so the sidebar still works when one page fails.
  errorComponent: (props) => (
    <AppShell>
      <RouteError {...props} />
    </AppShell>
  ),
});

/** A page failed to render or load: say so, log the class and code, offer a way on (voice-and-copy). */
function RouteError({ error, reset }: ErrorComponentProps) {
  const { t } = useTranslation();
  useEffect(() => {
    reportError('route', error);
  }, [error]);
  return (
    <>
      <PageHeader title={t('routeError.heading')} />
      <EmptyState
        icon={TriangleAlertIcon}
        title={t('routeError.title')}
        description={t('routeError.description')}
        action={
          <div className="flex gap-2">
            <Button onClick={reset}>{t('routeError.retry')}</Button>
            <Button variant="outline" render={<Link to="/" onClick={reset} />}>
              {t('routeError.home')}
            </Button>
          </div>
        }
      />
    </>
  );
}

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
