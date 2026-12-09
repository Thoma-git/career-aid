import { createTRPCClient, routerType } from '@trpc/client';
import { ipcLink } from 'electron-trpc/renderer';

// A type-only import: no main-process code reaches the renderer bundle.
import type { AppRouter } from '../../main/ipc/router';

/** The renderer's only way to reach core; pages call it from TanStack Query hooks. */
export const trpc = createTRPCClient({ router: routerType<AppRouter>(), links: [ipcLink()] });
