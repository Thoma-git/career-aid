import './styles/app.css';

import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createHashHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { TooltipProvider } from './components/ui/tooltip';
import { initLanguage } from './lib/language';
import { initTheme } from './lib/theme';
import { routeTree } from './routeTree.gen';

// Hash history (decision 0023): app:// serves files, so every route lives after index.html#.
const router = createRouter({ routeTree, history: createHashHistory() });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

// Every query is local IPC, never the network (decision 0008): a failure won't pass by retrying.
// Failures are logged by query key only, never with data (AGENTS.md, logs).
const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      console.error('career-aid: query failed', query.queryKey, error.message);
    },
  }),
  defaultOptions: {
    queries: { networkMode: 'always', retry: false },
    mutations: { networkMode: 'always', retry: false },
  },
});

initTheme();
initLanguage();

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
