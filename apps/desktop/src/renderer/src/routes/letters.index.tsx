import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/letters/')({
  component: () => (
    <PlaceholderPage
      to="/letters"
      title={(t) => t('letters.empty.title')}
      description={(t) => t('letters.empty.description')}
    />
  ),
});
