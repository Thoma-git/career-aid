import { createFileRoute, Link } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';
import { Button } from '@/components/ui/button';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/tracker/')({
  component: () => (
    <PlaceholderPage
      to="/tracker"
      title="No applications yet"
      description="Start one from a job in the Inbox."
      action={
        <Button variant="outline" render={<Link to="/inbox" />}>
          Go to Inbox
        </Button>
      }
    />
  ),
});
