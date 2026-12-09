import { createFileRoute, redirect } from '@tanstack/react-router';

// Settings opens on its first page until Workspaces exists (M1, IA §3): Language (decision 0024).
export const Route = createFileRoute('/settings/')({
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's redirect API
    throw redirect({ to: '/settings/language', replace: true });
  },
});
