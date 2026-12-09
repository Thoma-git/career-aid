import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { assertNever } from './assert-never';

describe('assertNever', () => {
  it('throws for any value that reaches it, naming the value', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.integer(), fc.boolean()), (value) => {
        expect(() => assertNever(value as never)).toThrow(String(value));
      }),
    );
  });
});
