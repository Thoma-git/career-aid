import { coverageConfigDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['apps/*', 'packages/*'],
    coverage: {
      provider: 'v8',
      include: ['{apps,packages}/*/src/**/*.{ts,tsx}'],
      exclude: coverageConfigDefaults.exclude,
      reporter: ['text', 'html'],
      thresholds: {
        // Test policy in docs/roadmap.md: >= 80 % lines for packages/core.
        'packages/core/src/**': { lines: 80 },
      },
    },
  },
});
