import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/repair')({ component: Repair });

function Repair() {
  const { t } = useTranslation();
  return (
    <PlaceholderPage
      to="/repair"
      title={t('repair.empty.title')}
      description={t('repair.empty.description')}
    />
  );
}
