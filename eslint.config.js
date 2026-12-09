// @ts-check
import { builtinModules } from 'node:module';

import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
import jsxA11y from 'eslint-plugin-jsx-a11y-x';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores([
    '**/dist/',
    '**/out/',
    '**/coverage/',
    'docs/',
    'examples/',
    'research_notes/',
    // shadcn CLI output stays as generated (components.md); tsc still checks it.
    'apps/desktop/src/renderer/src/components/ui/',
  ]),
  {
    files: ['**/*.{js,mjs,ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
  },
  {
    // Root config files and scripts run on Node.
    files: ['*.{js,mjs,ts}', 'scripts/**'],
    languageOptions: { globals: globals.node },
  },
  {
    // Core, AI and render reach files, network and processes only through Platform (spec §3).
    // tsc already rejects Node globals there (no Node typings); this names the reason and covers Electron.
    files: ['packages/*/src/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*', ...builtinModules, 'electron', '@career-aid/desktop'],
              message: 'Go through the Platform interface (spec §3).',
            },
          ],
        },
      ],
    },
  },
  {
    // Plain browser scripts copied as they are (theme-init.js runs before the bundle); no tsconfig covers them.
    files: ['apps/desktop/src/renderer/public/**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.browser, sourceType: 'script' },
  },
  {
    files: ['**/*.tsx'],
    extends: [reactHooks.configs.flat.recommended, jsxA11y.configs.recommended],
    languageOptions: { globals: globals.browser },
  },
  prettier,
);
