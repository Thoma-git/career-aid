import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/letters/')({ component: Letters });

function Letters() {
  const { t } = useTranslation();
  return (
    <PlaceholderPage
      to="/letters"
      title={t('letters.empty.title')}
      description={t('letters.empty.description')}
    />
  );
}
