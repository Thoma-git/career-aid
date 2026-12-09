import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/inbox/')({
  component: () => (
    <PlaceholderPage
      to="/inbox"
      title="No jobs yet"
      description="Paste a link to a posting, or set up a saved search to get recommendations."
    />
  ),
});
