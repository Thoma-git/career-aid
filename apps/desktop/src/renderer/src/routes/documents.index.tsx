import { createFileRoute } from '@tanstack/react-router';
import { FolderIcon } from 'lucide-react';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';

// English until M0.9 moves every string into i18next. Empty-state copy: IA §4.
export const Route = createFileRoute('/documents/')({ component: Page });

function Page() {
  return (
    <>
      <PageHeader title="Documents" />
      <EmptyState
        icon={FolderIcon}
        title="No documents yet"
        description="Upload transcripts, references and certificates once; applications pick them from here."
      />
    </>
  );
}
