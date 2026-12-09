import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/letters/')({
  component: () => (
    <PlaceholderPage
      to="/letters"
      title="No letters yet"
      description="Letters and messages you write for applications appear here."
    />
  ),
});
