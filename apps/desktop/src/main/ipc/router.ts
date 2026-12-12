// The IPC router: every call from the renderer lands here (spec §3, decision 0019).
// Procedures are built with query/mutation/subscription from trpc.ts, which require a Zod input
// and output schema; numbers and strings get bounds; everything crossing IPC is plain JSON.
import { setTimeout as sleep } from 'node:timers/promises';

import { z } from 'zod';

import { createTrpc } from './trpc';

export interface RouterDeps {
  /** Sends stack traces with errors; true only in unpackaged builds. */
  isDev: boolean;
  appInfo: { version: string; platform: string };
  /** The main log: one line per call, never profile content. */
  log: (line: string) => void;
}

/** Where a renderer error was caught (renderer/src/lib/error-reporting.ts). */
export const RENDERER_ERROR_SOURCES = ['window', 'rejection', 'route'] as const;

/** A class name or code such as "TypeError" or "ERR_ABORTED": never free text. */
const errorWord = z.string().regex(/^[A-Za-z][\w.-]{0,63}$/);

const rendererErrorInput = z.strictObject({
  source: z.enum(RENDERER_ERROR_SOURCES),
  name: errorWord,
  code: errorWord.optional(),
});

/** Renderer errors logged per run; a renderer stuck in a loop must not fill the log. */
export const RENDERER_ERROR_LIMIT = 50;

export function createAppRouter({ isDev, appInfo, log }: RouterDeps) {
  const { router, query, mutation, subscription } = createTrpc(isDev);

  let rendererErrors = 0;
  const system = router({
    info: query(
      {
        input: z.void(),
        output: z.strictObject({ version: z.string(), platform: z.string() }),
      },
      () => appInfo,
    ),

    reportError: mutation({ input: rendererErrorInput, output: z.void() }, ({ input }) => {
      rendererErrors++;
      if (rendererErrors > RENDERER_ERROR_LIMIT) return;
      const { source, name, code } = input;
      log(`renderer error (${source}): ${code ? `${name} ${code}` : name}`);
      if (rendererErrors === RENDERER_ERROR_LIMIT) {
        log(`renderer errors: limit of ${String(RENDERER_ERROR_LIMIT)} reached, no more logged`);
      }
    }),
  });

  // Examples for M0.5; removed once the first real procedures land (M1).
  let counter = 0;
  const example = router({
    increment: mutation(
      {
        input: z.strictObject({ amount: z.int().min(1).max(100) }),
        output: z.strictObject({ value: z.int() }),
      },
      ({ input }) => {
        counter += input.amount;
        return { value: counter };
      },
    ),

    ticks: subscription(
      {
        input: z.strictObject({
          intervalMs: z.int().min(50).max(10_000),
          count: z.int().min(1).max(1_000),
        }),
        output: z.strictObject({ n: z.int() }),
      },
      async function* ({ input, signal }) {
        for (let n = 1; n <= input.count; n++) {
          try {
            await sleep(input.intervalMs, undefined, { signal });
          } catch (error) {
            if (signal?.aborted) return; // cancelled
            throw error;
          }
          yield { n };
        }
      },
    ),
  });

  return router({ system, example });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
