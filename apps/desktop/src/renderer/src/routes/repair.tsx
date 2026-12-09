import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/repair')({
  component: () => (
    <PlaceholderPage
      to="/repair"
      title="No issues"
      description="The data folder is checked each time it opens; anything wrong shows up here with a fix."
    />
  ),
});
