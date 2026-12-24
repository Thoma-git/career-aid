import { defineProject } from 'vitest/config';

import { rendererAlias } from './renderer-alias.ts';

export default defineProject({
  resolve: { alias: rendererAlias },
  test: {
    name: 'desktop',
    // Inlined so that tests mocking `electron` also reach electron-trpc's import of it.
    server: { deps: { inline: ['electron-trpc'] } },
  },
});
