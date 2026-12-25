// The master profile's query, and what the sidebar counts from it. Apart from profile.ts, which
// loads Zod with its forms: the sidebar is on every page.
import type { ProfileReadResult } from '@career-aid/core';
import { queryOptions } from '@tanstack/react-query';

import { trpc } from '@/trpc';

/** Under `profile`, which a change signal marks stale; the folder keeps two workspaces apart. */
export const profileQuery = (root: string) =>
  queryOptions({
    queryKey: ['profile', root],
    queryFn: (): Promise<ProfileReadResult> => trpc.profile.get.query(),
  });

/** How many of these items wait to be confirmed. */
export const unconfirmedIn = (items: { provenance: { verified: boolean } }[]): number =>
  items.filter((item) => !item.provenance.verified).length;

/** How many items of the whole profile wait to be confirmed; 0 while there is none to read. */
export function unconfirmedTotal(read: ProfileReadResult | undefined): number {
  if (read?.outcome !== 'loaded' || !read.profile) return 0;
  const lists = Object.values(read.profile).filter((part) => Array.isArray(part));
  return lists.reduce((total, items) => total + unconfirmedIn(items), 0);
}
