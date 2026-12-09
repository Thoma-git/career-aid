import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/documents/')({
  component: () => (
    <PlaceholderPage
      to="/documents"
      title={(t) => t('documents.empty.title')}
      description={(t) => t('documents.empty.description')}
    />
  ),
});
