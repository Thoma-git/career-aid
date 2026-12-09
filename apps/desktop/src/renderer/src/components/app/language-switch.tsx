import { useTranslation } from 'react-i18next';

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { LANGUAGE_NAMES, LANGUAGES, setLanguage } from '@/lib/language';

/** German or English for the app's own words; applied at once and kept. */
export function LanguageSwitch() {
  const { t, i18n } = useTranslation();

  return (
    <ToggleGroup
      aria-label={t('language.title')}
      variant="outline"
      value={[i18n.resolvedLanguage ?? 'en']}
      onValueChange={(values: unknown[]) => {
        const next = LANGUAGES.find((language) => values.includes(language));
        if (next) setLanguage(next);
      }}
    >
      {LANGUAGES.map((language) => (
        <ToggleGroupItem
          key={language}
          value={language}
          // Each name is in its own language; lang lets a screen reader say it right.
          lang={language}
          // Same "on" style as the theme switch.
          className="aria-pressed:border-primary aria-pressed:bg-primary/10"
        >
          {LANGUAGE_NAMES[language]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
