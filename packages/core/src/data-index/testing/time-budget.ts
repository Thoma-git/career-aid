// Timing budgets in tests. `pnpm coverage` slows the code down, so vitest.config.ts provides
// `timeBudgets: false` there and the time is only recorded.
import { expect, inject } from 'vitest';

declare module 'vitest' {
  export interface ProvidedContext {
    timeBudgets: boolean;
  }
}

/** Expect `ms` to stay under `budgetMs`, except in a coverage run. */
export function expectWithinBudget(ms: number, budgetMs: number): void {
  if (inject('timeBudgets')) expect(ms, `${String(ms)} ms`).toBeLessThan(budgetMs);
}
