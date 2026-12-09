// The only way to build an IPC procedure (decision 0019). It takes a Zod input schema: `z.void()`
// or a strict object. A missing schema is a compile error. A loose object can't be told apart by
// type, so it throws when the router is built (and in router.test.ts).
import { initTRPC } from '@trpc/server';
import { z } from 'zod';

type InputSchema = z.ZodVoid | z.ZodObject;

export function createTrpc(isDev: boolean) {
  const t = initTRPC.create({ isDev });
  return {
    router: t.router,
    procedure: <TInput extends InputSchema>(input: TInput) => {
      if (input instanceof z.ZodObject && !(input.def.catchall instanceof z.ZodNever)) {
        throw new TypeError(
          'IPC object inputs must be z.strictObject, so unknown keys are refused',
        );
      }
      return t.procedure.input(input);
    },
  };
}
