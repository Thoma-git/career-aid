import { createFileRoute } from '@tanstack/react-router';
import { FileTextIcon } from 'lucide-react';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/cvs/')({ component: Page });

function Page() {
  return (
    <>
      <PageHeader title="CVs" />
      <EmptyState
        icon={FileTextIcon}
        title="No CVs yet"
        description="Create a General CV from your master profile, then tailor copies for applications."
      />
    </>
  );
}
