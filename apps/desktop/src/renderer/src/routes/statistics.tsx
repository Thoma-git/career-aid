import { createFileRoute } from '@tanstack/react-router';
import { ChartColumnIcon } from 'lucide-react';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/statistics')({ component: Page });

function Page() {
  return (
    <>
      <PageHeader title="Statistics" />
      <EmptyState
        icon={ChartColumnIcon}
        title="No statistics yet"
        description="Statistics start once you've applied to a few jobs."
      />
    </>
  );
}
