// The workspace procedures (decisions 0041, 0044): the welcome screen's create, open, try the
// example data, recreate a manifest and take over; the session's state and close; the known
// folders, switching, forgetting and showing one in the file manager; the sync note; and the change signals. The folder picker runs
// in the main process. The only path an input carries names an entry of the app config's list,
// which the session checks. Outputs use core's own schemas.
import {
  ActionResult,
  ForgetOutcome,
  KnownWorkspace,
  SessionState,
  ShowOutcome,
  SwitchResult,
  TakeOverTarget,
  UiLanguage,
  WorkspaceChange,
  type WorkspaceSession,
} from '@career-aid/core';
import { z } from 'zod';

import type { createTrpc } from './trpc';

const language = z.strictObject({ language: UiLanguage });
/** A known folder's path, as `known` gave it; the session refuses any other. */
const knownPath = z.strictObject({ path: z.string().min(1).max(4096) });

/**
 * The session's changes until `signal` aborts. A change already waiting isn't queued again: the
 * renderer refetches what it shows, so one signal covers a burst.
 */
export async function* changesOf(
  session: Pick<WorkspaceSession, 'onChange'>,
  signal: AbortSignal | undefined,
): AsyncGenerator<WorkspaceChange> {
  const waiting = new Set<WorkspaceChange['changed']>();
  let wake: (() => void) | null = null;
  const stop = session.onChange(({ changed }) => {
    waiting.add(changed);
    wake?.();
  });
  const onAbort = () => wake?.();
  signal?.addEventListener('abort', onAbort);
  try {
    while (!signal?.aborted) {
      const [next] = waiting;
      if (next) {
        waiting.delete(next);
        yield { changed: next };
        continue;
      }
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
      wake = null;
    }
  } finally {
    stop();
    signal?.removeEventListener('abort', onAbort);
  }
}

export function workspaceRouter(
  { router, query, mutation, subscription }: ReturnType<typeof createTrpc>,
  session: WorkspaceSession,
) {
  return router({
    state: query({ input: z.void(), output: SessionState }, () => session.state()),
    create: mutation({ input: language, output: ActionResult }, ({ input }) =>
      session.create(input.language),
    ),
    open: mutation({ input: z.void(), output: ActionResult }, () => session.open()),
    openDemo: mutation({ input: z.void(), output: ActionResult }, () => session.openDemo()),
    recreateManifest: mutation({ input: language, output: ActionResult }, ({ input }) =>
      session.recreateManifest(input.language),
    ),
    takeOver: mutation(
      { input: z.strictObject({ target: TakeOverTarget }), output: ActionResult },
      ({ input }) => session.takeOver(input.target),
    ),
    close: mutation({ input: z.void(), output: z.void() }, () => session.close()),
    known: query({ input: z.void(), output: z.array(KnownWorkspace) }, () => session.known()),
    switchTo: mutation({ input: knownPath, output: SwitchResult }, ({ input }) =>
      session.switchTo(input.path),
    ),
    forget: mutation({ input: knownPath, output: ForgetOutcome }, ({ input }) =>
      session.forget(input.path),
    ),
    show: mutation({ input: knownPath, output: ShowOutcome }, ({ input }) =>
      session.show(input.path),
    ),
    dismissSyncNote: mutation({ input: z.void(), output: z.void() }, () =>
      session.dismissSyncNote(),
    ),
    changes: subscription({ input: z.void(), output: WorkspaceChange }, ({ signal }) =>
      changesOf(session, signal),
    ),
  });
}
