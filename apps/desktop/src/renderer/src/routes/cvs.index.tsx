import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/cvs/')({ component: Cvs });

function Cvs() {
  const { t } = useTranslation();
  return (
    <PlaceholderPage
      to="/cvs"
      title={t('cvs.empty.title')}
      description={t('cvs.empty.description')}
    />
  );
}
