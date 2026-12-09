// The IPC router: every call from the renderer lands here (spec §3, decision 0019).
// Rules: every procedure declares a Zod `.input()` (`z.void()` when it takes none), objects are
// strict, and everything crossing IPC is plain JSON. router.test.ts checks the first rule.
import { setTimeout as sleep } from 'node:timers/promises';

import { initTRPC } from '@trpc/server';
import { z } from 'zod';

export interface RouterDeps {
  /** Sends stack traces with errors; true only in unpackaged builds. */
  isDev: boolean;
  appInfo: { version: string; platform: string };
}

export function createAppRouter({ isDev, appInfo }: RouterDeps) {
  const t = initTRPC.create({ isDev });

  // Examples for M0.5; removed once the first real procedures land (M1).
  let counter = 0;
  const example = t.router({
    increment: t.procedure
      .input(z.strictObject({ amount: z.int().min(1).max(100) }))
      .mutation(({ input }) => {
        counter += input.amount;
        return { value: counter };
      }),

    ticks: t.procedure
      .input(
        z.strictObject({
          intervalMs: z.int().min(50).max(10_000),
          count: z.int().min(1).max(1_000),
        }),
      )
      .subscription(async function* ({ input, signal }) {
        for (let n = 1; n <= input.count; n++) {
          try {
            await sleep(input.intervalMs, undefined, { signal });
          } catch {
            return; // cancelled
          }
          yield { n };
        }
      }),
  });

  return t.router({
    system: t.router({
      info: t.procedure.input(z.void()).query(() => ({ ...appInfo })),
    }),
    example,
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
