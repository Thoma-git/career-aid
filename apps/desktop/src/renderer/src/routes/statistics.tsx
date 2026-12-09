import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/statistics')({
  component: () => (
    <PlaceholderPage
      to="/statistics"
      title={(t) => t('statistics.empty.title')}
      description={(t) => t('statistics.empty.description')}
    />
  ),
});
