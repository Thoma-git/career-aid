import { describe, expect, it } from 'vitest';

import { expectWithinBudget } from './time-budget';

describe('expectWithinBudget', () => {
  it('refuses a test file not named *.timed.test.ts, which would run in parallel with the rest', () => {
    expect(() => {
      expectWithinBudget(1, 2000);
    }).toThrow('*.timed.test.ts');
  });
});
