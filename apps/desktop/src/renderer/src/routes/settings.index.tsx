import { createFileRoute, redirect } from '@tanstack/react-router';

import { SETTINGS_PAGES } from '@/lib/nav';

// Settings opens on its first page until Workspaces exists (M1, IA §3).

export const Route = createFileRoute('/settings/')({
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's redirect API
    throw redirect({ to: SETTINGS_PAGES[0].to, replace: true });
  },
});
