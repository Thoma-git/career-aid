import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/documents/')({
  component: () => (
    <PlaceholderPage
      to="/documents"
      title="No documents yet"
      description="Upload transcripts, references and certificates once; applications pick them from here."
    />
  ),
});
