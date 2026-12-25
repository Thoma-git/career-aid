import { createFileRoute, redirect } from '@tanstack/react-router';

// IA §3 opens on Personal, which comes with M2.3; until then, on the first section there is.
export const Route = createFileRoute('/profile/')({
  beforeLoad: () => {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's redirect API
    throw redirect({ to: '/profile/$section', params: { section: 'experience' }, replace: true });
  },
});
