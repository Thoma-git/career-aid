import { useTranslation } from 'react-i18next';

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { getLanguage, LANGUAGE_NAMES, LANGUAGES, setLanguage } from '@/lib/language';

import { PRESSED_CLASS } from './theme-switch';

/** German or English for the app's own words; applied at once and kept. */
export function LanguageSwitch() {
  // Re-renders when the language changes.
  const { t } = useTranslation();

  return (
    <ToggleGroup
      aria-label={t('language.title')}
      variant="outline"
      value={[getLanguage()]}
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
          className={PRESSED_CLASS}
        >
          {LANGUAGE_NAMES[language]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
