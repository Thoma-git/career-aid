import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['apps/*', 'packages/*', 'scripts'],
    coverage: {
      include: ['{apps,packages}/*/src/**/*.{ts,tsx}', 'scripts/**/*.ts'],
      reporter: ['text', 'html'],
      thresholds: {
        // Test policy in docs/roadmap.md: >= 80 % lines for packages/core.
        'packages/core/src/**': { lines: 80 },
      },
    },
  },
});
