import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { PlaceholderPage } from '@/components/app/placeholder-page';

// Empty-state copy: IA §4.
export const Route = createFileRoute('/inbox/')({ component: Inbox });

function Inbox() {
  const { t } = useTranslation();
  return (
    <PlaceholderPage
      to="/inbox"
      title={t('inbox.empty.title')}
      description={t('inbox.empty.description')}
    />
  );
}
