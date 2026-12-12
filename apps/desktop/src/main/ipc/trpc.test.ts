import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createTrpc, inputSchemaProblem } from './trpc';

describe('inputSchemaProblem', () => {
  it.each([
    ['z.void()', z.void()],
    ['a strict object', z.strictObject({ a: z.string() })],
    [
      'strict objects nested in arrays, optionals, unions and tuples',
      z.strictObject({
        list: z.array(z.strictObject({ n: z.int() })),
        maybe: z.strictObject({ b: z.boolean() }).optional().nullable(),
        either: z.union([z.strictObject({ a: z.string() }), z.literal('none')]),
        pair: z.tuple([z.strictObject({ x: z.number() }), z.string()]),
        kind: z.discriminatedUnion('t', [
          z.strictObject({ t: z.literal('a') }),
          z.strictObject({ t: z.literal('b'), n: z.int() }),
        ]),
        withDefault: z.strictObject({ c: z.string() }).default({ c: 'x' }),
        trimmed: z
          .string()
          .max(10)
          .transform((v) => v.trim()),
      }),
    ],
  ])('accepts %s', (_name, schema) => {
    expect(inputSchemaProblem(schema)).toBeUndefined();
  });

  it.each([
    ['z.object at the top', z.object({ a: z.string() }), '(input)'],
    ['z.looseObject at the top', z.looseObject({ a: z.string() }), '(input)'],
    ['a nested z.object', z.strictObject({ inner: z.object({ a: z.string() }) }), 'inner'],
    [
      'an object inside an array',
      z.strictObject({ list: z.array(z.object({ a: z.string() })) }),
      'list[]',
    ],
    [
      'an object inside an optional union',
      z.strictObject({ u: z.union([z.string(), z.object({ a: z.string() })]).optional() }),
      'u',
    ],
    ['a record', z.strictObject({ map: z.record(z.string(), z.string()) }), 'map'],
    ['a top-level record', z.record(z.string(), z.number()), '(input)'],
    ['z.any', z.strictObject({ value: z.any() }), 'value'],
    ['z.unknown', z.strictObject({ value: z.unknown() }), 'value'],
    [
      'a record behind z.preprocess',
      z.strictObject({ m: z.preprocess((v) => v, z.record(z.string(), z.string())) }),
      'm',
    ],
    ['a date (not plain JSON)', z.strictObject({ when: z.date() }), 'when'],
    ['a catchall', z.strictObject({ a: z.string() }).catchall(z.string()), '(input)'],
  ])('refuses %s, naming where', (_name, schema, where) => {
    expect(inputSchemaProblem(schema)).toContain(where);
  });
});

describe('procedure builders', () => {
  const { router, query, mutation, subscription } = createTrpc(false);

  it('refuses a loose input when the router is built', () => {
    expect(() =>
      query({ input: z.strictObject({ a: z.object({}) }), output: z.void() }, () => undefined),
    ).toThrow(/strict/);
  });

  it('checks a query result against its output schema', async () => {
    const r = router({
      good: query({ input: z.void(), output: z.strictObject({ n: z.int() }) }, () => ({ n: 1 })),
      // The cast stands in for a resolver whose result drifted from its declared schema.
      bad: query(
        { input: z.void(), output: z.strictObject({ n: z.int() }) },
        () => ({ n: 'one' }) as unknown as { n: number },
      ),
    });
    const caller = r.createCaller({});
    await expect(caller.good()).resolves.toEqual({ n: 1 });
    await expect(caller.bad()).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
  });

  it('strips keys the output schema does not name, so nothing extra reaches the renderer', async () => {
    const r = router({
      m: mutation(
        { input: z.void(), output: z.object({ n: z.int() }) },
        () => ({ n: 1, secret: 'x' }) as { n: number },
      ),
    });
    await expect(r.createCaller({}).m()).resolves.toEqual({ n: 1 });
  });

  it('checks every item a subscription yields', async () => {
    const r = router({
      s: subscription(
        { input: z.void(), output: z.strictObject({ n: z.int() }) },
        async function* () {
          yield await Promise.resolve({ n: 1 });
          yield { n: 1.5 };
        },
      ),
    });
    const seen: number[] = [];
    const run = async () => {
      for await (const item of await r.createCaller({}).s()) seen.push(item.n);
    };
    await expect(run()).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
    expect(seen).toEqual([1]);
  });
});
