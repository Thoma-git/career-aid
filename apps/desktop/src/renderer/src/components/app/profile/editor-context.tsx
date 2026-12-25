// What the parts of the profile editor share (decision 0046): saving one edit at a time, whether
// the last one worked, and the check that no unsaved text is lost when the person moves on.
import type { MasterProfile, ProfileChange, ProfileEdit, ProfileRefusal } from '@career-aid/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useBlocker } from '@tanstack/react-router';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { setLeaveCheck } from '@/lib/leave-check';
import { profileQuery } from '@/lib/profile';
import { workspaceStateQuery } from '@/lib/workspace';
import { trpc } from '@/trpc';

type EditFailure = ProfileRefusal | 'failed';

export interface EditRequest {
  /** The edit, made from the profile as the folder holds it now; null: no longer possible. */
  edit: (profile: MasterProfile) => ProfileEdit | null;
  /** Runs before the page shows the new profile. Empty when nothing changed. */
  onSaved?: (changes: ProfileChange[]) => void;
  /** The form whose text this saves: a failure stands until that form is saved or gone. */
  form?: Guard;
}

/** A form with text that may not be saved yet. */
export interface Guard {
  /** Saves what it can; false if something is left that can't be saved as it is. */
  settle: () => Promise<boolean>;
}

interface Editor {
  /** The open folder: names the profile's query. */
  root: string;
  profile: MasterProfile;
  readOnly: boolean;
  /** Saves one edit; answers whether it is stored. */
  run: (request: EditRequest) => Promise<boolean>;
  status: 'idle' | 'saving' | 'saved';
  /** The last change that isn't stored, and whether its text is still in a form. */
  failure: { code: EditFailure; inForm: boolean } | null;
  /** Runs the failed change again. */
  retry: () => void;
  /** Adds a form to the ones checked before the page changes; returns the removal. */
  guard: (guard: Guard) => () => void;
  /** Settles the forms (all, or the ones given). If text would be lost, asks whether to discard it. */
  mayLeave: (guards?: Guard[]) => Promise<boolean>;
}

const EditorContext = createContext<Editor | null>(null);

export function useEditor(): Editor {
  const editor = use(EditorContext);
  if (!editor) throw new Error('useEditor needs a ProfileEditorProvider');
  return editor;
}

class Refused extends Error {
  constructor(readonly code: ProfileRefusal) {
    super(code);
  }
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

  /** Edits asked for and not answered yet, this one included. */
  const waiting = useRef(0);
  const save = useMutation({
    mutationKey: ['profile', 'edit'],
    // One at a time, in order: each edit is made from the result of the one before.
    scope: { id: 'profile' },
    mutationFn: async ({ edit, onSaved }: EditRequest) => {
      const state = client.getQueryData(workspaceStateQuery.queryKey);
      // Another workspace opened while this edit waited: it must not end up there.
      if (state?.status !== 'open' || state.root !== root) throw new Refused('no-folder');
      // Read afresh: an update replaces the whole entry, so one made from what the page shows would
      // undo an edit outside the app that the page doesn't know of yet.
      const now = await trpc.profile.get.query();
      if (now.outcome === 'refused') throw new Refused(now.code);
      if (!now.profile) throw new Refused('no-profile');
      const next = edit(now.profile);
      if (!next) throw new Refused('not-found');
      const result = await trpc.profile.edit.mutate(next);
      if (result.outcome === 'refused') throw new Refused(result.code);
      // A read that started before the edit must not overwrite its result.
      await client.cancelQueries({ queryKey });
      onSaved?.(result.outcome === 'saved' ? result.changes : []);
      // With more edits waiting, the page already shows moves this result doesn't have: the last
      // one's result has them all.
      if (waiting.current === 1) {
        client.setQueryData(queryKey, { outcome: 'loaded', profile: result.profile });
      }
    },
    // The profile may have changed outside the app: show it as it is now.
    onError: () => client.invalidateQueries({ queryKey }),
  });
  const [failed, setFailed] = useState<{ code: EditFailure; request: EditRequest } | null>(null);
  const { mutateAsync } = save;
  const run = useCallback(
    async (request: EditRequest) => {
      waiting.current += 1;
      try {
        await mutateAsync(request);
        // Another form's text that failed is still not stored: that failure stands.
        setFailed((last) =>
          last?.request.form && last.request.form !== request.form ? last : null,
        );
        return true;
      } catch (error) {
        // The mutation cache logged it.
        setFailed({ code: error instanceof Refused ? error.code : 'failed', request });
        return false;
      } finally {
        waiting.current -= 1;
      }
    },
    [mutateAsync],
  );
  const retry = useCallback(() => {
    if (!failed) return;
    // A form saves the text it holds now, not what it held then.
    void (failed.request.form?.settle() ?? run(failed.request));
  }, [failed, run]);
  const status = save.isPending ? 'saving' : save.isSuccess ? 'saved' : 'idle';
  const failure = useMemo(
    () => failed && { code: failed.code, inForm: failed.request.form !== undefined },
    [failed],
  );

  const guards = useRef(new Set<Guard>());
  const guard = useCallback((each: Guard) => {
    guards.current.add(each);
    return () => {
      guards.current.delete(each);
      setFailed((last) => (last?.request.form === each ? null : last));
    };
  }, []);

  const [asking, setAsking] = useState(false);
  const answer = useRef<((leave: boolean) => void) | null>(null);
  const mayLeave = useCallback(async (some?: Guard[]) => {
    const settled = await Promise.all((some ?? [...guards.current]).map((each) => each.settle()));
    if (settled.every(Boolean)) return true;
    // A second way out while the dialog is open answers the first with "stay".
    answer.current?.(false);
    return new Promise<boolean>((resolve) => {
      answer.current = resolve;
      setAsking(true);
    });
  }, []);
  const reply = (leave: boolean) => {
    setAsking(false);
    answer.current?.(leave);
    answer.current = null;
  };

  useBlocker({
    shouldBlockFn: async () => {
      // Another workspace has opened, and the way there already asked.
      const state = client.getQueryData(workspaceStateQuery.queryKey);
      if (state?.status !== 'open' || state.root !== root) return false;
      return !(await mayLeave());
    },
    // Electron would refuse to close the window without saying why.
    enableBeforeUnload: false,
  });
  useEffect(() => setLeaveCheck(mayLeave), [mayLeave]);
  useEffect(() => {
    // Closing the window: save what the last field holds, if it can be saved.
    const flush = () => {
      for (const each of guards.current) void each.settle();
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
    };
  }, []);

  const editor = useMemo(
    () =>
      ({ root, profile, readOnly, run, status, failure, retry, guard, mayLeave }) satisfies Editor,
    [root, profile, readOnly, run, status, failure, retry, guard, mayLeave],
  );
  return (
    <EditorContext value={editor}>
      {children}
      <DiscardDialog open={asking} onReply={reply} />
    </EditorContext>
  );
}

function DiscardDialog({ open, onReply }: { open: boolean; onReply: (leave: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onReply(false);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('profile.discard.title')}</AlertDialogTitle>
          <AlertDialogDescription>{t('profile.discard.description')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('profile.discard.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              onReply(true);
            }}
          >
            {t('profile.discard.confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
