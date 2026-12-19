import { describe, expect, it, vi } from 'vitest';

import { createAppRouter, RENDERER_ERROR_LIMIT } from './router';
import { testWorkspace } from './test-workspace';

const deps = {
  isDev: false,
  appInfo: { version: '1.2.3', platform: 'linux' },
  log: () => undefined,
  workspace: (await testWorkspace()).session,
};
const callerFor = (signal?: AbortSignal) =>
  createAppRouter(deps).createCaller({}, signal ? { signal } : {});

describe('system.info (query)', () => {
  it('returns the app version and platform', async () => {
    await expect(callerFor().system.info()).resolves.toEqual({
      version: '1.2.3',
      platform: 'linux',
    });
  });
});

describe('system.reportError (mutation)', () => {
  it('logs the source, class and code, one line per report', async () => {
    const log = vi.fn();
    const caller = createAppRouter({ ...deps, log }).createCaller({});
    await caller.system.reportError({ source: 'window', name: 'TypeError' });
    await caller.system.reportError({
      source: 'route',
      name: 'TRPCClientError',
      code: 'NOT_FOUND',
    });
    expect(log.mock.calls).toEqual([
      ['renderer error (window): TypeError'],
      ['renderer error (route): TRPCClientError NOT_FOUND'],
    ]);
  });

  it(`stops logging after ${String(RENDERER_ERROR_LIMIT)} reports, and says so once`, async () => {
    const log = vi.fn();
    const caller = createAppRouter({ ...deps, log }).createCaller({});
    for (let i = 0; i < RENDERER_ERROR_LIMIT + 5; i++) {
      await caller.system.reportError({ source: 'rejection', name: 'Error' });
    }
    expect(log).toHaveBeenCalledTimes(RENDERER_ERROR_LIMIT + 1);
    expect(log).toHaveBeenLastCalledWith(expect.stringContaining('limit'));
  });

  it.each([
    ['a message as the name', { source: 'window', name: 'Cannot read /home/jane/cv.yaml' }],
    ['an unknown source', { source: 'console', name: 'Error' }],
    ['an over-long name', { source: 'window', name: 'E'.repeat(65) }],
    ['an extra key', { source: 'window', name: 'Error', message: 'x' }],
  ])('rejects %s as BAD_REQUEST, logging nothing', async (_name, input) => {
    const log = vi.fn();
    const report = createAppRouter({ ...deps, log }).createCaller({}).system.reportError as (
      input: unknown,
    ) => Promise<unknown>;
    await expect(report(input)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(log).not.toHaveBeenCalled();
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
    await expect(increment(input)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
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
    await expect(ticks(input)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('every procedure', () => {
  it('has an input schema and, except subscriptions, an output schema (a backstop for trpc.ts)', () => {
    const procedures = Object.entries(createAppRouter(deps)._def.procedures);
    expect(procedures.length).toBeGreaterThan(0);
    for (const [path, procedure] of procedures) {
      const def = (
        procedure as unknown as { _def: { inputs: unknown[]; output?: unknown; type: string } }
      )._def;
      expect(def.inputs, `${path} has no .input()`).not.toHaveLength(0);
      // A subscription checks each item inside the builder instead of with .output().
      if (def.type !== 'subscription') expect(def.output, `${path} has no .output()`).toBeDefined();
    }
  });
});
