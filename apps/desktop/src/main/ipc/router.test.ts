import { TRPCError } from '@trpc/server';
import { describe, expect, it } from 'vitest';

import { createAppRouter } from './router';

const deps = { isDev: false, appInfo: { version: '1.2.3', platform: 'linux' } };
const callerFor = (signal?: AbortSignal) =>
  createAppRouter(deps).createCaller({}, signal ? { signal } : {});

async function errorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return error instanceof TRPCError ? error.code : 'not a TRPCError';
  }
}

describe('system.info (query)', () => {
  it('returns the app version and platform', async () => {
    await expect(callerFor().system.info()).resolves.toEqual({
      version: '1.2.3',
      platform: 'linux',
    });
  });
});

describe('example.increment (mutation)', () => {
  it('adds the amount to a counter kept per router', async () => {
    const caller = callerFor();
    await expect(caller.example.increment({ amount: 2 })).resolves.toEqual({ value: 2 });
    await expect(caller.example.increment({ amount: 5 })).resolves.toEqual({ value: 7 });
    await expect(callerFor().example.increment({ amount: 1 })).resolves.toEqual({ value: 1 });
  });

  it.each([
    ['zero', { amount: 0 }],
    ['too large', { amount: 101 }],
    ['a fraction', { amount: 1.5 }],
    ['a string', { amount: '1' }],
    ['an unknown key', { amount: 1, extra: true }],
    ['no input', undefined],
  ])('rejects %s as BAD_REQUEST', async (_name, input) => {
    // Inputs come from the renderer untyped; the cast stands in for that.
    const increment = callerFor().example.increment as (input: unknown) => Promise<unknown>;
    expect(await errorCode(increment(input))).toBe('BAD_REQUEST');
  });
});

describe('example.ticks (subscription)', () => {
  async function collect(iterable: AsyncIterable<{ n: number }>, max = Infinity) {
    const seen: number[] = [];
    for await (const tick of iterable) {
      seen.push(tick.n);
      if (seen.length >= max) break;
    }
    return seen;
  }

  it('streams the requested number of ticks, then ends', async () => {
    const ticks = await callerFor().example.ticks({ intervalMs: 50, count: 3 });
    await expect(collect(ticks)).resolves.toEqual([1, 2, 3]);
  });

  it('stops at once when cancelled, without waiting for the next tick', async () => {
    const controller = new AbortController();
    const ticks = await callerFor(controller.signal).example.ticks({
      intervalMs: 10_000,
      count: 5,
    });
    const started = Date.now();
    const done = collect(ticks);
    setTimeout(() => {
      controller.abort();
    }, 20);
    await expect(done).resolves.toEqual([]);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it.each([
    ['an interval below 50 ms', { intervalMs: 10, count: 1 }],
    ['an interval above 10 s', { intervalMs: 10_001, count: 1 }],
    ['more than 1000 ticks', { intervalMs: 50, count: 1001 }],
    ['an unknown key', { intervalMs: 50, count: 1, extra: 1 }],
  ])('rejects %s as BAD_REQUEST', async (_name, input) => {
    const ticks = callerFor().example.ticks as (input: unknown) => Promise<unknown>;
    expect(await errorCode(ticks(input))).toBe('BAD_REQUEST');
  });
});

describe('every procedure', () => {
  it('declares a Zod input schema, so no input reaches a procedure unchecked', () => {
    const procedures = Object.entries(createAppRouter(deps)._def.procedures);
    expect(procedures.length).toBeGreaterThan(0);
    for (const [path, procedure] of procedures) {
      const { inputs } = (procedure as unknown as { _def: { inputs: unknown[] } })._def;
      expect(inputs, `${path} has no .input()`).not.toHaveLength(0);
    }
  });
});
