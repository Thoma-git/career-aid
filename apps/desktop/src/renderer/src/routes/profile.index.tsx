import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/profile/')({
  component: () => (
    <PlaceholderPage
      to="/profile"
      title="No profile yet"
      description="Your experience, education and skills appear here once you import a CV or add them."
    />
  ),
});
