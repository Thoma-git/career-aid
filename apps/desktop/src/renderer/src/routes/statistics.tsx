import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/statistics')({
  component: () => (
    <PlaceholderPage
      to="/statistics"
      title="No statistics yet"
      description="Statistics start once you've applied to a few jobs."
    />
  ),
});
