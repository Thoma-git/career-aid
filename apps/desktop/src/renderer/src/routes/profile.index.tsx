import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/profile/')({ component: Profile });

function Profile() {
  const { t } = useTranslation();
  return (
    <PlaceholderPage
      to="/profile"
      title={t('profile.empty.title')}
      description={t('profile.empty.description')}
    />
  );
}
