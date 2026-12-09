import { createFileRoute } from '@tanstack/react-router';
import { InboxIcon } from 'lucide-react';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/inbox/')({ component: Page });

function Page() {
  return (
    <>
      <PageHeader title="Inbox" />
      <EmptyState
        icon={InboxIcon}
        title="No jobs yet"
        description="Paste a link to a posting, or set up a saved search to get recommendations."
      />
    </>
  );
}
