import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { ThemeSwitch } from '@/components/app/theme-switch';

export const Route = createFileRoute('/settings/appearance')({ component: Appearance });

function Appearance() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="settings-theme" className="flex flex-col gap-3">
      <h2 id="settings-theme" className="text-section-title">
        {t('theme.title')}
      </h2>
      <p className="text-muted-foreground">{t('theme.description')}</p>
      <ThemeSwitch />
    </section>
  );
}
