import { createIPCHandler, type IPCHandler } from 'electron-trpc/main';

import { errorSummary } from './error-summary';
import { createAppRouter, type RouterDeps } from './router';
import { isAllowedSender } from './sender';

export interface IpcHandlerOptions extends RouterDeps {
  isAppUrl: (url: string) => boolean;
}

/** Serves the IPC router to the app's own page until disposed. */
export function startIpcHandler({ isAppUrl, ...deps }: IpcHandlerOptions): IPCHandler {
  const { log } = deps;
  const router = createAppRouter(deps);
  // The path comes from the renderer: only a known procedure name is logged, never other text.
  const knownPaths = new Set(Object.keys(router._def.procedures));

  return createIPCHandler({
    router,
    allow: (event) => isAllowedSender(isAppUrl, event),
    // One line per failed call: the path and the error code and class, never the input.
    onError: ({ path, error }) => {
      const name = knownPaths.has(path) ? JSON.stringify(path) : '(unknown procedure)';
      log(`IPC ${name} failed: ${errorSummary(error)}`);
    },
    // Our own preload exposes the link; no extra preload is registered on any session.
    preload: false,
  });
}
