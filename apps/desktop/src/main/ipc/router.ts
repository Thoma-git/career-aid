// The IPC router: every call from the renderer lands here (spec §3, decision 0019).
// Procedures are built with `procedure(schema)` from trpc.ts, which requires a Zod input; numbers
// and strings get bounds; everything crossing IPC is plain JSON.
import { setTimeout as sleep } from 'node:timers/promises';

import { z } from 'zod';

import { createTrpc } from './trpc';

export interface RouterDeps {
  /** Sends stack traces with errors; true only in unpackaged builds. */
  isDev: boolean;
  appInfo: { version: string; platform: string };
}

export function createAppRouter({ isDev, appInfo }: RouterDeps) {
  const { router, procedure } = createTrpc(isDev);

  // Examples for M0.5; removed once the first real procedures land (M1).
  let counter = 0;
  const example = router({
    increment: procedure(z.strictObject({ amount: z.int().min(1).max(100) })).mutation(
      ({ input }) => {
        counter += input.amount;
        return { value: counter };
      },
    ),

    ticks: procedure(
      z.strictObject({
        intervalMs: z.int().min(50).max(10_000),
        count: z.int().min(1).max(1_000),
      }),
    ).subscription(async function* ({ input, signal }) {
      for (let n = 1; n <= input.count; n++) {
        try {
          await sleep(input.intervalMs, undefined, { signal });
        } catch (error) {
          if (signal?.aborted) return; // cancelled
          throw error;
        }
        yield { n };
      }
    }),
  });

  return router({
    system: router({
      info: procedure(z.void()).query(() => appInfo),
    }),
    example,
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
