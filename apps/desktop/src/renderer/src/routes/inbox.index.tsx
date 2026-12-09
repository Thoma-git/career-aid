import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/inbox/')({
  component: () => (
    <PlaceholderPage
      to="/inbox"
      title={(t) => t('inbox.empty.title')}
      description={(t) => t('inbox.empty.description')}
    />
  ),
});
