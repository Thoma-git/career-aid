import { createFileRoute } from '@tanstack/react-router';
import { WrenchIcon } from 'lucide-react';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/repair')({ component: Page });

function Page() {
  return (
    <>
      <PageHeader title="Repair Center" />
      <EmptyState
        icon={WrenchIcon}
        title="No issues"
        description="The data folder is checked each time it opens; anything wrong shows up here with a fix."
      />
    </>
  );
}
