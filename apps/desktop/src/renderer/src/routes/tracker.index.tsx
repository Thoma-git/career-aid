import { createFileRoute, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { PlaceholderPage } from '@/components/app/placeholder-page';
import { Button } from '@/components/ui/button';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/tracker/')({ component: Tracker });

function Tracker() {
  const { t } = useTranslation();
  return (
    <PlaceholderPage
      to="/tracker"
      title={(t) => t('tracker.empty.title')}
      description={(t) => t('tracker.empty.description')}
      action={
        <Button variant="outline" render={<Link to="/inbox" />}>
          {t('tracker.empty.action')}
        </Button>
      }
    />
  );
}
