// How the person writes (IA #19, spec §6 step 6, decision 0048): the whole of writing-style.md in
// one text field, so what is on the page is what is in the file.
import type { WritingStyleEdit, WritingStyleRefusal } from '@career-aid/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { PlusIcon, TriangleAlertIcon } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { GRID, OpenFolder, PageRail, SaveStatus, WIDE } from '@/components/app/profile/page-frame';
import { type Guard, Refused, useSaver } from '@/components/app/profile/use-saver';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { writingStyleQuery } from '@/lib/criteria-query';
import { navItem } from '@/lib/nav';
import { profileQuery } from '@/lib/profile-query';
import { asTyped, withLetter } from '@/lib/writing-style';
import { trpc } from '@/trpc';

export const Route = createFileRoute('/profile/writing-style')({ component: WritingStylePage });

function WritingStylePage() {
  return <OpenFolder>{(folder) => <WritingStyle {...folder} />}</OpenFolder>;
}

function WritingStyle({ root, readOnly }: { root: string; readOnly: boolean }) {
  const { t } = useTranslation();
  const { data, isError } = useQuery(writingStyleQuery(root));
  const { data: read } = useQuery(profileQuery(root));
  const loaded = data?.outcome === 'loaded';
  // Once open, the editor stays: a file that can't be read any more must not take the text away.
  const [opened, setOpened] = useState(false);
  if (loaded && !opened) setOpened(true);
  return (
    <>
      <PageHeader title={navItem('/profile').label(t)} />
      <div className={GRID}>
        <PageRail profile={read?.outcome === 'loaded' ? read.profile : null} page="writing-style" />
        <div className={WIDE}>
          {opened ? (
            <StyleEditor root={root} stored={loaded ? data.text : undefined} readOnly={readOnly} />
          ) : isError ? (
            <p role="alert">{t('workspace.failed')}</p>
          ) : !data ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <EmptyState
              icon={TriangleAlertIcon}
              title={t('writingStyle.unreadable.title')}
              description={t('writingStyle.unreadable.description')}
            />
          )}
        </div>
      </div>
    </>
  );
}

function StyleEditor({
  root,
  stored,
  readOnly,
}: {
  root: string;
  /** The file's text, null without a file; undefined while it can't be read. */
  stored: string | null | undefined;
  readOnly: boolean;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const { queryKey } = writingStyleQuery(root);
  const { saver, dialog } = useSaver<string | null, WritingStyleEdit, null, WritingStyleRefusal>(
    root,
    {
      name: 'writing-style',
      queryKey,
      // Core compares the file with the edit's base itself.
      read: () => Promise.resolve(null),
      write: async (edit) => {
        const result = await trpc.writingStyle.save.mutate(edit);
        if (result.outcome === 'refused') throw new Refused(result.code);
        return { doc: edit.text, saved: null };
      },
      show: (doc) => {
        client.setQueryData(queryKey, { outcome: 'loaded', text: doc });
      },
    },
  );
  const { run, guard, dismiss, failure } = saver;
  const conflict = failure?.code === 'changed';

  const [text, setText] = useState(() => asTyped(stored ?? null));
  /** The file's text this edit began with. */
  const base = useRef(stored ?? null);
  const typed = useRef(text);
  const saving = useRef<Promise<boolean>>(Promise.resolve(true));
  const change = useCallback((next: string) => {
    typed.current = next;
    setText(next);
  }, []);

  const latest = useRef(stored);
  useEffect(() => {
    latest.current = stored;
    // The file changed outside the app: shown, unless there is unsaved text; saving that asks.
    if (stored === undefined || typed.current !== asTyped(base.current)) return;
    base.current = stored;
    if (typed.current !== asTyped(stored)) change(asTyped(stored));
  }, [stored, change]);

  const settling = useRef<() => Promise<boolean>>(() => Promise.resolve(true));
  const [self] = useState<Guard>(() => ({ settle: () => settling.current() }));
  /** Saves `sent` in place of the text this edit began with. */
  const store = useCallback(
    (sent: string) =>
      run({
        form: self,
        edit: () => ({ text: sent, base: base.current }),
        onSaved: () => {
          base.current = sent;
          latest.current = sent;
        },
      }),
    [run, self],
  );
  const settle = useCallback(async () => {
    await saving.current;
    if (typed.current === asTyped(base.current)) {
      // Nothing unsaved (any more): on with the file as it is now, and no conflict is left.
      const now = latest.current;
      if (now === undefined) return true;
      base.current = now;
      if (typed.current !== asTyped(now)) change(asTyped(now));
      dismiss(self);
      return true;
    }
    saving.current = store(typed.current);
    return saving.current;
  }, [store, dismiss, self, change]);
  useEffect(() => {
    settling.current = settle;
  }, [settle]);
  useEffect(() => guard(self), [guard, self]);

  /** After a conflict: go on from the file as it is now, with its text or the person's. */
  const resolve = async (keep: 'file' | 'mine') => {
    const now = await client.query(writingStyleQuery(root));
    if (now.outcome === 'refused') return;
    base.current = now.text;
    if (keep === 'file') {
      change(asTyped(now.text));
      dismiss(self);
    } else {
      await store(typed.current);
    }
    area.current?.focus();
  };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="text-section-title">
          {t('writingStyle.title')}
        </h2>
        <p className="text-muted-foreground">{t('writingStyle.description')}</p>
      </div>
      {conflict ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-feedback-warning-fg">
          {t('writingStyle.conflict.text')}
          <Button size="sm" variant="outline" onClick={() => void resolve('file')}>
            {t('writingStyle.conflict.file')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => void resolve('mine')}>
            {t('writingStyle.conflict.mine')}
          </Button>
        </div>
      ) : (
        <div className="mt-4">
          <SaveStatus state={saver} unreadable={t('writingStyle.unreadable.status')} />
        </div>
      )}
      <Textarea
        ref={area}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-hint`}
        className="min-h-80 bg-card"
        placeholder={t('writingStyle.placeholder')}
        maxLength={1_000_000}
        readOnly={readOnly}
        value={text}
        onChange={(event) => {
          change(event.target.value);
        }}
        onBlur={() => {
          // A conflict waits for the person's choice, unless they took their text back.
          if (!conflict || typed.current === asTyped(base.current)) void settle();
        }}
      />
      <p id={`${id}-hint`} className="text-caption text-muted-foreground">
        {t('writingStyle.hint')}
      </p>
      {!readOnly && (
        <Button
          variant="outline"
          className="self-start"
          onClick={() => {
            flushSync(() => {
              change(withLetter(typed.current, t('writingStyle.letterHeading')));
            });
            const field = area.current;
            if (!field) return;
            field.focus();
            field.setSelectionRange(field.value.length, field.value.length);
          }}
        >
          <PlusIcon aria-hidden />
          {t('writingStyle.addLetter')}
        </Button>
      )}
      {dialog}
    </div>
  );
}
