/**
 * The language of main-process messages, which have no i18next: German when the system prefers
 * it, otherwise English. The same rule as the renderer's pickLanguage.
 */
export function systemLanguage(preferredLanguages: readonly string[]): 'de' | 'en' {
  return preferredLanguages[0]?.toLowerCase().split('-')[0] === 'de' ? 'de' : 'en';
}
