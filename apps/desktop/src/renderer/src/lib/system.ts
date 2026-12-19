import { queryOptions } from '@tanstack/react-query';

import { trpc } from '@/trpc';

/** The app's version and platform; they don't change while the app runs. */
export const systemInfoQuery = queryOptions({
  queryKey: ['system', 'info'],
  queryFn: () => trpc.system.info.query(),
  staleTime: Infinity,
});
