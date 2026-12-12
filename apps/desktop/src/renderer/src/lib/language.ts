// The UI language (spec §15, decision 0024): German or English. The choice lives in localStorage
// until app settings exist (M1); until the user picks one, the app follows the OS language.
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

import de from '@/locales/de.json';
import en from '@/locales/en.json';

import { warnChoiceNotSaved } from './save-warning';

const LANGUAGE_KEY = 'career-aid.language';

export const LANGUAGES = ['de', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Each language by its own name, the same in every UI language (not a translation). */
export const LANGUAGE_NAMES: Record<Language, string> = { de: 'Deutsch', en: 'English' };

/** A stored choice wins; otherwise German when the OS's first language is German, else English. */
export function pickLanguage(stored: string | null, system: readonly string[]): Language {
  const choice = LANGUAGES.find((language) => language === stored);
  if (choice) return choice;
  return system[0]?.toLowerCase().split('-')[0] === 'de' ? 'de' : 'en';
}

function readStored(): string | null {
  try {
    return localStorage.getItem(LANGUAGE_KEY);
  } catch {
    return null;
  }
}

/** Called once before the first render; the resources are bundled, so this is synchronous. */
export function initLanguage(): void {
  const language = pickLanguage(readStored(), navigator.languages);
  document.documentElement.lang = language;
  i18next.on('languageChanged', (next) => {
    document.documentElement.lang = next;
  });
  void i18next.use(initReactI18next).init({
    resources: { de: { translation: de }, en: { translation: en } },
    lng: language,
    fallbackLng: 'en',
    // React escapes output already.
    interpolation: { escapeValue: false },
  });
}

/** Keeps and applies a new choice; every useTranslation() re-renders. */
export function setLanguage(language: Language): void {
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    // Storage unavailable: the choice lasts for this session only.
    warnChoiceNotSaved();
  }
  void i18next.changeLanguage(language);
}

/** The language in use. */
export function getLanguage(): Language {
  return pickLanguage(i18next.language, []);
}
