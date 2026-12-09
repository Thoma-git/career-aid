import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { assertNever } from './assert-never';

const unexpected = (value: unknown) => () => assertNever(value as never);

describe('assertNever', () => {
  it('names the discriminant of an unexpected union member', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('kind', 'type', 'status'),
        fc.stringMatching(/^[a-z-]{1,20}$/),
        (key, tag) => {
          expect(unexpected({ [key]: tag })).toThrow(
            `Unexpected value: object with ${key} "${tag}"`,
          );
        },
      ),
    );
  });

  it('never puts other field contents in the message (logs stay free of profile data)', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 3 }), (secret) => {
        let message = '';
        try {
          assertNever({ kind: 'job', title: secret, notes: [secret] } as never);
        } catch (error) {
          message = (error as Error).message;
        }
        expect(message).toBe('Unexpected value: object with kind "job"');
      }),
    );
  });

  it('throws an Error naming only the type for any other value', () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        expect(unexpected(value)).toThrow(
          /^Unexpected value: (object|string|number|boolean|undefined|bigint|symbol|null|array)/,
        );
      }),
    );
  });
});
