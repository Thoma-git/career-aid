import { configDefaults, defineProject } from 'vitest/config';

import { rendererAlias } from './renderer-alias.ts';

export default defineProject({
  resolve: { alias: rendererAlias },
  test: {
    name: 'desktop',
    // Tests with a time budget run in the root config's `timed` project.
    exclude: [...configDefaults.exclude, '**/*.timed.test.ts'],
    // Inlined so that tests mocking `electron` also reach electron-trpc's import of it.
    server: { deps: { inline: ['electron-trpc'] } },
  },
});
