// Reordering shows the new order at once and saves it.
import { entryEdit, type EntryTarget, moveEntry } from '@/lib/profile';

import { useEditor } from './editor-context';
import { useShowAtOnce } from './use-show-at-once';

export function useMoveEntry(target: EntryTarget): (id: string, to: number) => void {
  const { run } = useEditor();
  const showAtOnce = useShowAtOnce();
  return (id, to) => {
    showAtOnce((profile) => moveEntry(profile, target, id, to));
    void run({ edit: () => entryEdit(target, { op: 'move', id, to }) });
  };
}
