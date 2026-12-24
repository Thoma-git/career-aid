// Timing budgets in tests. A test that uses one is named `*.timed.test.ts`, so it runs in the
// `timed` project of vitest.config.ts, after the others and one file at a time. `pnpm coverage`
// slows the code down, so vitest.config.ts provides `timeBudgets: false` there and the time is
// only recorded.
import { expect, inject } from 'vitest';

declare module 'vitest' {
  export interface ProvidedContext {
    timeBudgets: boolean;
  }
}

/**
 * Expect `ms` to stay under `budgetMs`, except in a coverage run. Only for a `*.timed.test.ts`
 * file: anywhere else the budget would measure the other tests running beside it.
 */
export function expectWithinBudget(ms: number, budgetMs: number): void {
  if (!expect.getState().testPath?.endsWith('.timed.test.ts')) {
    throw new Error('A test with a time budget belongs in a *.timed.test.ts file');
  }
  if (inject('timeBudgets')) expect(ms, `${String(ms)} ms`).toBeLessThan(budgetMs);
}
