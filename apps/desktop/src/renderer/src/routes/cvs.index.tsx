import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/cvs/')({
  component: () => (
    <PlaceholderPage
      to="/cvs"
      title="No CVs yet"
      description="Create a General CV from your master profile, then tailor copies for applications."
    />
  ),
});
