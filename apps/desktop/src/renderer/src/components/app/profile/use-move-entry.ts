// Reordering shows the new order at once and saves it; if the save fails, the profile is read again,
// which puts the old order back.
import { useQueryClient } from '@tanstack/react-query';

import { entryEdit, type EntryTarget, moveEntry } from '@/lib/profile';
import { profileQuery } from '@/lib/profile-query';

import { useEditor } from './editor-context';

export function useMoveEntry(target: EntryTarget): (id: string, to: number) => void {
  const client = useQueryClient();
  const { root, run } = useEditor();
  return (id, to) => {
    void client.cancelQueries({ queryKey: profileQuery(root).queryKey });
    client.setQueryData(profileQuery(root).queryKey, (shown) =>
      shown?.outcome === 'loaded' && shown.profile
        ? { ...shown, profile: moveEntry(shown.profile, target, id, to) }
        : shown,
    );
    void run({ edit: () => entryEdit(target, { op: 'move', id, to }) });
  };
}
