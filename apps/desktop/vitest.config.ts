import { defineProject } from 'vitest/config';

import { rendererAlias } from './renderer-alias.ts';

export default defineProject({
  resolve: { alias: rendererAlias },
  test: {
    name: 'desktop',
    // Vitest blanks CSS imports by default; the cn test reads the generated theme as text.
    css: { include: [/tokens\.css/] },
    // Inlined so that tests mocking `electron` also reach electron-trpc's import of it.
    server: { deps: { inline: ['electron-trpc'] } },
  },
});
