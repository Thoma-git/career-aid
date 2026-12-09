import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { LanguageSwitch } from '@/components/app/language-switch';

// Spec §15 "Language & locale": the UI language now; document language and locale preset join in M1.
export const Route = createFileRoute('/settings/language')({ component: LanguageSettings });

function LanguageSettings() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="settings-language" className="flex flex-col gap-3">
      <h2 id="settings-language" className="text-section-title">
        {t('language.title')}
      </h2>
      <p className="text-muted-foreground">{t('language.description')}</p>
      <LanguageSwitch />
    </section>
  );
}
