import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/cvs/')({
  component: () => (
    <PlaceholderPage
      to="/cvs"
      title={(t) => t('cvs.empty.title')}
      description={(t) => t('cvs.empty.description')}
    />
  ),
});
