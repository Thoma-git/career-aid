// Shows a change before core has saved it, for choices whose control draws the stored profile. If
// the save fails, the profile is read again, which puts the old state back (editor-context.tsx).
import type { MasterProfile } from '@career-aid/core';
import { useQueryClient } from '@tanstack/react-query';

import { profileQuery } from '@/lib/profile-query';

import { useEditor } from './editor-context';

export function useShowAtOnce(): (change: (profile: MasterProfile) => MasterProfile) => void {
  const client = useQueryClient();
  const { root } = useEditor();
  const { queryKey } = profileQuery(root);
  return (change) => {
    void client.cancelQueries({ queryKey });
    client.setQueryData(queryKey, (shown) =>
      shown?.outcome === 'loaded' && shown.profile
        ? { ...shown, profile: change(shown.profile) }
        : shown,
    );
  };
}
