// Saving one edit at a time, whether the last one worked, and the check that no unsaved text is
// lost when the person moves on (decision 0046). The profile, the criteria and the writing style
// each have one, on a page of its own.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useBlocker } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmContent } from '@/components/app/confirm-content';
import { AlertDialog } from '@/components/ui/alert-dialog';
import { setLeaveCheck } from '@/lib/leave-check';
import { workspaceStateQuery } from '@/lib/workspace';

/** One kind of file the page edits: what it holds, an edit of it, and what a saved edit reports. */
export interface SaveStore<Doc, Edit, Saved> {
  /** Names the mutation in the log and the queue its saves wait in. */
  name: string;
  queryKey: readonly unknown[];
  /** Reads the file as it is now; throws {@link Refused}. */
  read: () => Promise<Doc>;
  /** Stores an edit; throws {@link Refused}. */
  write: (edit: Edit) => Promise<{ doc: Doc; saved: Saved }>;
  /** Puts the stored document into the query. */
  show: (doc: Doc) => void;
}

/** Core refused a read or an edit. */
export class Refused extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

interface SaveRequest<Doc, Edit, Saved> {
  /** The edit, made from the file as the folder holds it now; null: no longer possible. */
  edit: (doc: Doc) => Edit | null;
  /** Runs before the page shows the new state. */
  onSaved?: (saved: Saved) => void;
  /** The form whose text this saves: a failure stands until that form is saved or gone. */
  form?: Guard;
}

/** A form with text that may not be saved yet. */
export interface Guard {
  /** Saves what it can; false if something is left that can't be saved as it is. */
  settle: () => Promise<boolean>;
}

export interface SaveState<Code extends string = string> {
  status: 'idle' | 'saving' | 'saved';
  /** The last change that isn't stored, and whether its text is still in a form. */
  failure: { code: Code | 'failed'; inForm: boolean } | null;
  /** Runs the failed change again. */
  retry: () => void;
}

export interface Saver<Doc, Edit, Saved, Code extends string = string> extends SaveState<Code> {
  /** Saves one edit; answers whether it is stored. */
  run: (request: SaveRequest<Doc, Edit, Saved>) => Promise<boolean>;
  /** Adds a form to the ones checked before the page changes; returns the removal. */
  guard: (guard: Guard) => () => void;
  /** Drops the form's failure: it holds nothing unsaved any more. */
  dismiss: (form: Guard) => void;
  /** Settles the forms (all, or the ones given). If text would be lost, asks whether to discard it. */
  mayLeave: (guards?: Guard[]) => Promise<boolean>;
}

/** The saver of the open folder `root`, and the dialog it asks with, for the page to render. */
export function useSaver<Doc, Edit, Saved, Code extends string>(
  root: string,
  store: SaveStore<Doc, Edit, Saved>,
): { saver: Saver<Doc, Edit, Saved, Code>; dialog: React.ReactNode } {
  const client = useQueryClient();
  const { queryKey } = store;

  /** Edits asked for and not answered yet, this one included. */
  const waiting = useRef(0);
  const save = useMutation({
    mutationKey: [store.name, 'edit'],
    // One at a time, in order: each edit is made from the result of the one before.
    scope: { id: store.name },
    mutationFn: async ({ edit, onSaved }: SaveRequest<Doc, Edit, Saved>) => {
      const state = client.getQueryData(workspaceStateQuery.queryKey);
      // Another workspace opened while this edit waited: it must not end up there.
      if (state?.status !== 'open' || state.root !== root) throw new Refused('no-folder');
      // Read afresh: an update replaces the whole entry, so one made from what the page shows would
      // undo an edit outside the app that the page doesn't know of yet.
      const next = edit(await store.read());
      if (next === null) throw new Refused('not-found');
      const { doc, saved } = await store.write(next);
      // A read that started before the edit must not overwrite its result.
      await client.cancelQueries({ queryKey });
      onSaved?.(saved);
      // With more edits waiting, the page already shows moves this result doesn't have: the last
      // one's result has them all.
      if (waiting.current === 1) {
        store.show(doc);
      }
    },
    // The file may have changed outside the app: show it as it is now.
    onError: () => client.invalidateQueries({ queryKey }),
  });
  const [failed, setFailed] = useState<{
    code: Code | 'failed';
    request: SaveRequest<Doc, Edit, Saved>;
  } | null>(null);
  const { mutateAsync } = save;
  const run = useCallback(
    async (request: SaveRequest<Doc, Edit, Saved>) => {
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
        setFailed({ code: error instanceof Refused ? (error.code as Code) : 'failed', request });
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
  const dismiss = useCallback((form: Guard) => {
    setFailed((last) => (last?.request.form === form ? null : last));
  }, []);
  const guard = useCallback(
    (each: Guard) => {
      guards.current.add(each);
      return () => {
        guards.current.delete(each);
        dismiss(each);
      };
    },
    [dismiss],
  );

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

  const saver = useMemo(
    () => ({ run, status, failure, retry, guard, dismiss, mayLeave }) as const,
    [run, status, failure, retry, guard, dismiss, mayLeave],
  );
  return { saver, dialog: <DiscardDialog open={asking} onReply={reply} /> };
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
      <ConfirmContent
        title={t('profile.discard.title')}
        description={t('profile.discard.description')}
        cancelLabel={t('profile.discard.cancel')}
        confirmLabel={t('profile.discard.confirm')}
        onConfirm={() => {
          onReply(true);
        }}
      />
    </AlertDialog>
  );
}
