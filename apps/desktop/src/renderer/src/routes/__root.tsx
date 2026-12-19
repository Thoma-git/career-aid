// The root route: every page inside the shell, except /welcome (decision 0041), which is the only
// page reachable while no data folder is open. Onboarding (outside the shell) arrives in M2.
import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  type ErrorComponentProps,
  Link,
  Outlet,
  redirect,
  useLocation,
  useRouter,
} from '@tanstack/react-router';
import { CompassIcon, TriangleAlertIcon } from 'lucide-react';
import { Component, lazy, type ReactNode, Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { AppShell } from '@/components/app/app-shell';
import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { StatusBanner } from '@/components/app/status-banner';
import { Button, buttonVariants } from '@/components/ui/button';
import { reportError } from '@/lib/error-reporting';
import { workspaceStateQuery } from '@/lib/workspace';

// Dev builds only (decision 0023): /dev/kitchen-sink is answered here, not by a route file, so the
// route tree is the same in every build and the constant condition drops the chunk from releases.
const KitchenSink = import.meta.env.DEV ? lazy(() => import('@/dev/kitchen-sink')) : null;

const WELCOME = '/welcome';

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // While no folder is open, every page leads to the welcome screen. The welcome screen stays
  // reachable with one open: it shows a warning after create, and the demo banner leads back.
  beforeLoad: async ({ context, location }) => {
    if (location.pathname === WELCOME) return;
    // If the state can't be read (the failure is logged), the welcome screen still works.
    const state = await context.queryClient.query(workspaceStateQuery).catch(() => null);
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's redirect API
    if (state?.status !== 'open') throw redirect({ to: WELCOME, replace: true });
  },
  component: Root,
  notFoundComponent: NotFound,
  // Inside the shell, so the sidebar still works when one page fails; without it when the shell
  // itself is what failed, so the error screen can't fail the same way.
  errorComponent: (props) => (
    <ShellBoundary fallback={<RouteError {...props} bare />}>
      <AppShell>
        <RouteError {...props} />
      </AppShell>
    </ShellBoundary>
  ),
});

function Root() {
  const { pathname } = useLocation();
  if (pathname === WELCOME) return <Outlet />;
  return (
    <AppShell>
      <StatusBanner />
      <Outlet />
    </AppShell>
  );
}

class ShellBoundary extends Component<{ fallback: ReactNode; children: ReactNode }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    reportError('route', error);
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** A page failed to render or load: say so, log the class and code, offer a way on (voice-and-copy). */
function RouteError({ error, reset, bare = false }: ErrorComponentProps & { bare?: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  useEffect(() => {
    reportError('route', error);
  }, [error]);
  // A failed loader stays failed until the router reloads it; reset alone would show this again.
  const retry = () => {
    reset();
    void router.invalidate();
  };
  const content = (
    <EmptyState
      icon={TriangleAlertIcon}
      title={t('routeError.title')}
      description={t('routeError.description')}
      action={
        <div className="flex gap-2">
          <Button onClick={retry}>{t('routeError.retry')}</Button>
          <Link to="/" onClick={reset} className={buttonVariants({ variant: 'outline' })}>
            {t('routeError.home')}
          </Link>
        </div>
      }
    />
  );
  // Bare: no page header, which needs the shell's command palette.
  if (bare) return <main className="p-8">{content}</main>;
  return (
    <>
      <PageHeader title={t('routeError.heading')} />
      {content}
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
