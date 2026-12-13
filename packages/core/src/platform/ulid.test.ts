import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { Id } from '../schema/shared';
import { encodeUlid } from './ulid';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const timeOf = (id: string) => {
  let t = 0;
  for (const c of id.slice(0, 10)) t = t * 32 + ALPHABET.indexOf(c);
  return t;
};

const bytes = (fill: number) => new Uint8Array(10).fill(fill);

describe('encodeUlid', () => {
  it('encodes time and randomness as 26 Crockford base32 characters', () => {
    expect(encodeUlid(0, bytes(0))).toBe('00000000000000000000000000');
    expect(encodeUlid(2 ** 48 - 1, bytes(255))).toBe('7ZZZZZZZZZZZZZZZZZZZZZZZZZ');
    // The example from the ULID spec's time component: 1469918176385 → 01ARYZ6S41.
    expect(encodeUlid(1469918176385, bytes(0)).slice(0, 10)).toBe('01ARYZ6S41');
  });

  it('always yields a valid Id that sorts by time and decodes back to it', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 48 - 1 }),
        fc.integer({ min: 0, max: 2 ** 48 - 1 }),
        fc.uint8Array({ minLength: 10, maxLength: 10 }),
        fc.uint8Array({ minLength: 10, maxLength: 10 }),
        (t1, t2, r1, r2) => {
          const a = encodeUlid(t1, r1);
          const b = encodeUlid(t2, r2);
          expect(Id.safeParse(a).success).toBe(true);
          expect(timeOf(a)).toBe(t1);
          if (t1 < t2) expect(a < b).toBe(true);
        },
      ),
    );
  });

  it('refuses a time outside 48 bits and randomness that is not 10 bytes', () => {
    expect(() => encodeUlid(-1, bytes(0))).toThrow(RangeError);
    expect(() => encodeUlid(2 ** 48, bytes(0))).toThrow(RangeError);
    expect(() => encodeUlid(1.5, bytes(0))).toThrow(RangeError);
    expect(() => encodeUlid(0, new Uint8Array(9))).toThrow(RangeError);
  });
});
