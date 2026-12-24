import { configDefaults, defineConfig } from 'vitest/config';

/** Tests with a time budget; apps/desktop/vitest.config.ts names them too. */
const TIMED_TESTS = '**/*.timed.test.ts';

export default defineConfig({
  test: {
    projects: [
      // apps/desktop's own config leaves the timed tests out.
      'apps/*',
      ...['packages/ai', 'packages/core', 'packages/render', 'scripts'].map((root) => ({
        test: {
          name: root === 'scripts' ? 'scripts' : `@career-aid/${root.slice('packages/'.length)}`,
          root,
          exclude: [...configDefaults.exclude, TIMED_TESTS],
        },
      })),
      // Tests with a time budget (such as roadmap M1.8's "500 jobs < 2 s") measure the code, not
      // the machine: they run after every other project, one file at a time (roadmap M2.0).
      {
        test: {
          name: 'timed',
          include: [`{apps,packages}/*/src/${TIMED_TESTS}`],
          fileParallelism: false,
          sequence: { groupOrder: 1 },
        },
      },
    ],
    // Coverage instrumentation slows the code down, so `pnpm coverage` records the times without
    // asserting them.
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
