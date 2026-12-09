import { createIPCHandler, type IPCHandler } from 'electron-trpc/main';

import { createAppRouter, type RouterDeps } from './router';
import { isAllowedSender } from './sender';

export interface IpcHandlerOptions extends RouterDeps {
  isAppUrl: (url: string) => boolean;
  /** Receives one line per failed call: the path and the error code, never the input. */
  log: (line: string) => void;
}

/** Serves the IPC router to the app's own page until disposed. */
export function startIpcHandler({ isAppUrl, log, ...deps }: IpcHandlerOptions): IPCHandler {
  return createIPCHandler({
    router: createAppRouter(deps),
    allow: (event) => isAllowedSender(isAppUrl, event),
    onError: ({ path, error }) => {
      log(`IPC ${JSON.stringify(path)} failed: ${error.code}`);
    },
    // Our own preload exposes the link; no extra preload is registered on any session.
    preload: false,
  });
}
