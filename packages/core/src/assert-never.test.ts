import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { assertNever } from './assert-never';

const unexpected = (value: unknown) => () => assertNever(value as never);

describe('assertNever', () => {
  it('throws an Error naming only the type of any value', () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        expect(unexpected(value)).toThrow(
          /^Unexpected value of type (object|array|null|string|number|boolean|undefined|bigint|symbol)$/,
        );
      }),
    );
  });

  it('keeps every field value out of the message (logs stay free of profile data)', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        expect(unexpected({ kind: text, title: text })).toThrow(
          /^Unexpected value of type object$/,
        );
        expect(unexpected(text)).toThrow(/^Unexpected value of type string$/);
      }),
    );
  });
});
