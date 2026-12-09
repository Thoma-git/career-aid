import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createTrpc } from './trpc';

describe('procedure builder', () => {
  const { procedure } = createTrpc(false);

  it('accepts z.void() and strict objects', () => {
    expect(() => procedure(z.void())).not.toThrow();
    expect(() => procedure(z.strictObject({ a: z.string() }))).not.toThrow();
  });

  it.each([
    ['z.object (drops unknown keys)', z.object({ a: z.string() })],
    ['z.looseObject (keeps them)', z.looseObject({ a: z.string() })],
  ])('refuses %s', (_name, schema) => {
    expect(() => procedure(schema)).toThrow(/z\.strictObject/);
  });
});
