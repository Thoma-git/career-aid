import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['apps/*', 'packages/*', 'scripts'],
    // Timing budgets (such as roadmap M1.8's "500 jobs < 2 s") hold for plain code; coverage
    // instrumentation slows it down, so `pnpm coverage` records the times without asserting them.
    provide: { timeBudgets: !process.argv.some((arg) => arg.startsWith('--coverage')) },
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
