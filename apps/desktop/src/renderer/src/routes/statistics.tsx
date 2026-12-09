import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/statistics')({ component: Statistics });

function Statistics() {
  const { t } = useTranslation();
  return (
    <PlaceholderPage
      to="/statistics"
      title={t('statistics.empty.title')}
      description={t('statistics.empty.description')}
    />
  );
}
