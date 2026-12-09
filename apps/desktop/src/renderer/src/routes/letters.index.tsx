import { createFileRoute } from '@tanstack/react-router';
import { PenLineIcon } from 'lucide-react';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/letters/')({ component: Page });

function Page() {
  return (
    <>
      <PageHeader title="Letters" />
      <EmptyState
        icon={PenLineIcon}
        title="No letters yet"
        description="Letters and messages you write for applications appear here."
      />
    </>
  );
}
