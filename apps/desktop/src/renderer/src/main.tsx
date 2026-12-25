import './lib/zod';
import './styles/app.css';

import { CSPProvider } from '@base-ui/react/csp-provider';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createHashHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { AppToasts } from './components/app/app-toasts';
import { TooltipProvider } from './components/ui/tooltip';
import { initErrorReporting } from './lib/error-reporting';
import { initLanguage } from './lib/language';
import { initTheme } from './lib/theme';
import { routeTree } from './routeTree.gen';

// Every query is local IPC, never the network (decision 0008): a failure won't pass by retrying.
// Failures are logged by procedure path and error code only (AGENTS.md, logs): the rest of a
// query key holds the input, and a message can carry content.
function logFailure(kind: 'query' | 'mutation', key: readonly unknown[] | undefined, error: Error) {
  const code = (error as { data?: { code?: unknown } }).data?.code;
  console.error(
    `career-aid: ${kind} failed`,
    JSON.stringify(key?.[0] ?? null),
    typeof code === 'string' ? code : error.name,
  );
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      logFailure('query', query.queryKey, error);
    },
  }),
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      logFailure('mutation', mutation.options.mutationKey, error);
    },
  }),
  defaultOptions: {
    queries: { networkMode: 'always', retry: false },
    mutations: { networkMode: 'always', retry: false },
  },
});

// Hash history (decision 0023): app:// serves files, so every route lives after index.html#.
// The query client is the router's context: the root route reads the open folder through it.
const router = createRouter({
  routeTree,
  history: createHashHistory(),
  context: { queryClient },
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

initErrorReporting();
initTheme();
initLanguage();

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        {/* Base UI's Select adds a <style> tag to hide its scrollbar, which the CSP refuses. */}
        <CSPProvider disableStyleElements>
          <TooltipProvider>
            <RouterProvider router={router} />
            <AppToasts />
          </TooltipProvider>
        </CSPProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
