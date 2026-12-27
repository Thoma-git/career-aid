// The lists inside an item (spec §6): its bullet library and, for education, its courses. A row shows
// the text and tags; Edit opens its form in place. Every row saves on its own.
import type { MasterProfile, ProfileSection } from '@career-aid/core';
import { CopyIcon, PencilIcon, PlusIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { SortableList } from '@/components/app/sortable-list';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getLanguage, LANGUAGE_NAMES } from '@/lib/language';
import { entryEdit, pickText, skillsProvenBy } from '@/lib/profile';
import { bulletKind, courseKind, type FormKind } from '@/lib/profile-form';
import { nestedHints } from '@/lib/profile-hints';

import { DeleteButton } from './delete-button';
import { useEditor } from './editor-context';
import { BilingualField, FormScopeProvider, TagsField, TextField } from './fields';
import { HintLine } from './hint-line';
import { useMoveEntry } from './use-move-entry';
import { useAutosaveForm } from './use-autosave-form';
import type { Guard } from './use-saver';

type Bullet = MasterProfile['experience'][number]['bullets'][number];
type Course = MasterProfile['education'][number]['courses'][number];
type NestedEntry = Bullet | Course;
type ListName = 'bullets' | 'courses';

const LISTS: Record<
  ListName,
  {
    kind: FormKind;
    title: (t: TFunction) => string;
    hint: (t: TFunction) => string;
    add: (t: TFunction) => string;
    unnamed: (t: TFunction) => string;
  }
> = {
  bullets: {
    kind: bulletKind,
    title: (t) => t('profile.bullets.title'),
    hint: (t) => t('profile.bullets.hint'),
    add: (t) => t('profile.bullets.add'),
    unnamed: (t) => t('profile.bullets.new'),
  },
  courses: {
    kind: courseKind,
    title: (t) => t('profile.courses.title'),
    hint: (t) => t('profile.courses.hint'),
    add: (t) => t('profile.courses.add'),
    unnamed: (t) => t('profile.courses.new'),
  },
};

const textOf = (entry: NestedEntry) =>
  pickText('text' in entry ? entry.text : entry.name, getLanguage());

export function NestedList({
  section,
  itemId,
  list,
  entries,
}: {
  section: ProfileSection;
  itemId: string;
  list: ListName;
  entries: NestedEntry[];
}) {
  const { t } = useTranslation();
  const { profile, bothLanguages, readOnly, run, mayLeave } = useEditor();
  const { kind, title, hint, add, unnamed } = LISTS[list];
  const target = { section, itemId, list } as const;
  const move = useMoveEntry(target);
  /** The open form: an entry's id, or the new entry's, which keeps its form once it has an id. */
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ n: number; id: string | null } | null>(null);
  const drafts = useRef(0);
  const guard = useRef<Guard | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  /** Closes the open form, once its text is saved or given up; then runs `next`. */
  const switchTo = async (next: () => void) => {
    if (guard.current && !(await mayLeave([guard.current]))) return;
    setOpen(null);
    setDraft(null);
    next();
  };
  const remove = (id: string) => {
    void run({
      edit: () => entryEdit(target, { op: 'delete', id }),
    }).then((done) => {
      if (!done) return;
      // The row that held the focus is gone.
      heading.current?.focus();
    });
  };
  const formProps = {
    kind,
    target,
    onGuard: (next: Guard | null) => {
      guard.current = next;
    },
    onDone: () => void switchTo(() => undefined),
  };
  const rows = entries
    .filter((entry) => entry.id !== draft?.id)
    .map((entry) => ({ id: entry.id, name: textOf(entry), entry }));

  return (
    <section aria-label={title(t)} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 ref={heading} tabIndex={-1} className="font-semibold outline-none">
          {title(t)}
        </h3>
        {!readOnly && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void switchTo(() => {
                // A number never used before, so the form starts empty.
                drafts.current += 1;
                setDraft({ n: drafts.current, id: null });
              })
            }
          >
            <PlusIcon aria-hidden />
            {add(t)}
          </Button>
        )}
      </div>
      <p className="text-caption text-muted-foreground">{hint(t)}</p>
      <SortableList entries={rows} label={title(t)} disabled={readOnly} onMove={move}>
        {({ id, name, entry }, handle) => (
          <div className="flex items-start gap-1.5 rounded-lg border border-border bg-background p-2">
            {handle}
            {open === id ? (
              <NestedForm key={id} {...formProps} item={entry} name={name} />
            ) : (
              <>
                <div className="flex min-w-0 flex-1 flex-col gap-1 py-1">
                  <p className="break-words select-text">{name}</p>
                  {entry.tags.length > 0 && (
                    <ul className="flex flex-wrap gap-1" aria-label={t('profile.field.tags')}>
                      {entry.tags.map((tag) => (
                        <li key={tag}>
                          <Badge variant="secondary">{tag}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                  {nestedHints(entry, bothLanguages).map((hint) =>
                    hint.kind === 'no-result' ? (
                      <HintLine key={hint.kind}>{t('profile.hint.noResult')}</HintLine>
                    ) : (
                      <HintLine key={hint.lang}>
                        {t('profile.field.gap', { language: LANGUAGE_NAMES[hint.lang] })}
                      </HintLine>
                    ),
                  )}
                </div>
                {!readOnly && (
                  <div className="flex flex-none">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('profile.action.editNamed', { name })}
                      onClick={() =>
                        void switchTo(() => {
                          setOpen(id);
                        })
                      }
                    >
                      <PencilIcon aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('profile.action.duplicateNamed', { name })}
                      onClick={() =>
                        void run({ edit: () => entryEdit(target, { op: 'duplicate', id }) })
                      }
                    >
                      <CopyIcon aria-hidden />
                    </Button>
                    <DeleteButton
                      compact
                      name={name}
                      skills={skillsProvenBy(profile, id)}
                      onDelete={() => {
                        remove(id);
                      }}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </SortableList>
      {draft && (
        <div className="flex rounded-lg border border-border bg-background p-3">
          <NestedForm
            key={draft.n}
            {...formProps}
            item={entries.find((entry) => entry.id === draft.id)}
            name={unnamed(t)}
            onCreated={(id) => {
              setDraft({ ...draft, id });
            }}
          />
        </div>
      )}
    </section>
  );
}

function NestedForm({
  kind,
  target,
  item,
  name,
  onGuard,
  onDone,
  onCreated,
}: {
  kind: FormKind;
  target: { section: ProfileSection; itemId: string; list: ListName };
  item: NestedEntry | undefined;
  name: string;
  onGuard: (guard: Guard | null) => void;
  onDone: () => void;
  onCreated?: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { readOnly } = useEditor();
  const { control, errors, commit, guard } = useAutosaveForm({
    kind,
    target,
    item,
    ...(onCreated && { onCreated }),
  });
  const root = useRef<HTMLDivElement>(null);
  const report = useRef(onGuard);
  useEffect(() => {
    report.current(guard);
    const last = report.current;
    return () => {
      last(null);
    };
  }, [guard]);
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('input, textarea')?.focus();
  }, []);

  return (
    <div
      ref={root}
      role="group"
      aria-label={name}
      className="flex min-w-0 flex-1 flex-col gap-4 py-1"
    >
      <FormScopeProvider value={{ control, errors, commit, readOnly }}>
        {target.list === 'bullets' ? (
          <>
            <BilingualField name="text" label={t('profile.bullets.text')} required multiline />
            <TextField
              name="metrics"
              label={t('profile.bullets.metrics')}
              description={t('profile.bullets.metricsHint')}
              multiline
            />
          </>
        ) : (
          <>
            <BilingualField name="name" label={t('profile.courses.name')} required />
            <div className="grid grid-cols-2 gap-4">
              <TextField name="credits" label={t('profile.courses.credits')} expected="number" />
              <TextField name="grade" label={t('profile.field.grade')} />
            </div>
          </>
        )}
        <TagsField />
      </FormScopeProvider>
      <Button size="sm" variant="secondary" className="self-start" onClick={onDone}>
        {t('profile.action.done')}
      </Button>
    </div>
  );
}
