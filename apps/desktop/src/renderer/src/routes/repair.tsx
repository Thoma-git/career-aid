import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/repair')({
  component: () => (
    <PlaceholderPage
      to="/repair"
      title={(t) => t('repair.empty.title')}
      description={(t) => t('repair.empty.description')}
    />
  ),
});
