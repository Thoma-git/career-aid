// i18next-cli (decision 0024): `pnpm lint` checks that every UI string is a key and that the
// translation files hold exactly the keys the code uses. Texts are written by hand in both files.
import { defineConfig } from 'i18next-cli';

export default defineConfig({
  locales: ['en', 'de'],
  extract: {
    input: ['src/renderer/src/**/*.{ts,tsx}'],
    // The dev-only kitchen sink stays English and isn't in release builds (decision 0024).
    ignore: ['src/renderer/src/dev/**', 'src/renderer/src/**/*.test.{ts,tsx}'],
    output: 'src/renderer/src/locales/{{language}}.json',
    defaultNS: false,
    primaryLanguage: 'en',
    // A missing key is a failed check, never a placeholder value.
    defaultValue: '',
    indentation: 2,
  },
  lint: {
    // shadcn CLI output stays as generated (components.md); its text comes in through props.
    ignore: ['src/renderer/src/components/ui/**'],
    checkConcatenation: 'error',
    checkTranslationPlaceholders: 'error',
  },
});
