import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'desktop',
    // Inlined so that tests mocking `electron` also reach electron-trpc's import of it.
    server: { deps: { inline: ['electron-trpc'] } },
  },
});
