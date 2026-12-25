import { createFileRoute, redirect } from '@tanstack/react-router';

// IA §3: Profile opens on Personal.
export const Route = createFileRoute('/profile/')({
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's redirect API
    throw redirect({ to: '/profile/$section', params: { section: 'personal' }, replace: true });
  },
});
