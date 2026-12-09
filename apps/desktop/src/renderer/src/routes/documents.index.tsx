import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/documents/')({ component: Documents });

function Documents() {
  const { t } = useTranslation();
  return (
    <PlaceholderPage
      to="/documents"
      title={t('documents.empty.title')}
      description={t('documents.empty.description')}
    />
  );
}
