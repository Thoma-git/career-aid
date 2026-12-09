import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { Skeleton } from '@/components/ui/skeleton';
import { trpc } from '@/trpc';

// English until M0.9 moves every string into i18next.
export const Route = createFileRoute('/settings/about')({ component: About });

function About() {
  const info = useQuery({
    queryKey: ['system', 'info'],
    queryFn: () => trpc.system.info.query(),
    // The version doesn't change while the app runs.
    staleTime: Infinity,
  });
  return (
    <section aria-labelledby="settings-about" className="flex flex-col gap-3">
      <h2 id="settings-about" className="text-section-title">
        career-aid
      </h2>
      {info.isPending && <Skeleton className="h-5 w-32" />}
      {info.isError && <p className="text-muted-foreground">The version could not be read.</p>}
      {info.data && <p>Version {info.data.version}</p>}
    </section>
  );
}
