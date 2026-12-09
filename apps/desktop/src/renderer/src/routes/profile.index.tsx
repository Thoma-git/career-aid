import { createFileRoute } from '@tanstack/react-router';
import { UserRoundIcon } from 'lucide-react';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/profile/')({ component: Page });

function Page() {
  return (
    <>
      <PageHeader title="Profile" />
      <EmptyState
        icon={UserRoundIcon}
        title="No profile yet"
        description="Your experience, education and skills appear here once you import a CV or add them."
      />
    </>
  );
}
