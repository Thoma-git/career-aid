import { createFileRoute, Link } from '@tanstack/react-router';
import { SquareKanbanIcon } from 'lucide-react';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/tracker/')({ component: Page });

function Page() {
  return (
    <>
      <PageHeader title="Tracker" />
      <EmptyState
        icon={SquareKanbanIcon}
        title="No applications yet"
        description="Start one from a job in the Inbox."
        action={
          <Button variant="outline" render={<Link to="/inbox" />}>
            Go to Inbox
          </Button>
        }
      />
    </>
  );
}
