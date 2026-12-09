import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/profile/')({
  component: () => (
    <PlaceholderPage
      to="/profile"
      title={(t) => t('profile.empty.title')}
      description={(t) => t('profile.empty.description')}
    />
  ),
});
