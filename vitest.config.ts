import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/*'],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      exclude: ['**/*.test.ts'],
      reporter: ['text', 'html'],
      thresholds: {
        // Test policy in docs/roadmap.md: >= 80 % lines for packages/core.
        'packages/core/src/**': { lines: 80 },
      },
    },
  },
});
