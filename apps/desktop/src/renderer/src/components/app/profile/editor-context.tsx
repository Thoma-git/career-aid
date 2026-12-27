// What the parts of the profile editor share (decision 0046): the profile, and how to save an edit.
import type { MasterProfile, ProfileChange, ProfileEdit, ProfileRefusal } from '@career-aid/core';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, use, useMemo } from 'react';

import { usesBothLanguages } from '@/lib/profile-hints';
import { profileQuery } from '@/lib/profile-query';
import { trpc } from '@/trpc';

import { Refused, type Saver, useSaver } from './use-saver';

interface Editor extends Saver<MasterProfile, ProfileEdit, ProfileChange[], ProfileRefusal> {
  /** The open folder: names the profile's query. */
  root: string;
  profile: MasterProfile;
  /** The profile has text in German and in English: a missing one is worth a hint. */
  bothLanguages: boolean;
  readOnly: boolean;
}

const EditorContext = createContext<Editor | null>(null);

export function useEditor(): Editor {
  const editor = use(EditorContext);
  if (!editor) throw new Error('useEditor needs a ProfileEditorProvider');
  return editor;
}

export function ProfileEditorProvider({
  root,
  profile,
  readOnly,
  children,
}: {
  root: string;
  profile: MasterProfile;
  readOnly: boolean;
  children: React.ReactNode;
}) {
  const client = useQueryClient();
  const { queryKey } = profileQuery(root);
  const { saver, dialog } = useSaver<MasterProfile, ProfileEdit, ProfileChange[], ProfileRefusal>(
    root,
    {
      name: 'profile',
      queryKey,
      read: async () => {
        const now = await trpc.profile.get.query();
        if (now.outcome === 'refused') throw new Refused(now.code);
        if (!now.profile) throw new Refused('no-profile');
        return now.profile;
      },
      write: async (edit) => {
        const result = await trpc.profile.edit.mutate(edit);
        if (result.outcome === 'refused') throw new Refused(result.code);
        // Empty when nothing changed.
        return { doc: result.profile, saved: result.outcome === 'saved' ? result.changes : [] };
      },
      show: (doc) => {
        client.setQueryData(queryKey, { outcome: 'loaded', profile: doc });
      },
    },
  );
  const bothLanguages = useMemo(() => usesBothLanguages(profile), [profile]);
  const editor = useMemo(
    () => ({ ...saver, root, profile, bothLanguages, readOnly }) satisfies Editor,
    [saver, root, profile, bothLanguages, readOnly],
  );
  return (
    <EditorContext value={editor}>
      {children}
      {dialog}
    </EditorContext>
  );
}
