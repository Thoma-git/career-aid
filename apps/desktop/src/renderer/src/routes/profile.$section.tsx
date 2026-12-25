// The profile editor (IA #17, wireframe 17, spec §6, decision 0046): the sections, the items of one,
// and the chosen item. `?item=` holds the choice, so back and links lead to it; `new` is an item not
// stored yet.
import type { MasterProfile } from '@career-aid/core';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/react-router';
import {
  BriefcaseIcon,
  FolderGit2Icon,
  GraduationCapIcon,
  type LucideIcon,
  PlusIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { ProfileEditorProvider, useEditor } from '@/components/app/profile/editor-context';
import { ItemDetail } from '@/components/app/profile/item-detail';
import { StartProfile } from '@/components/app/profile/start-profile';
import { UnconfirmedBadge } from '@/components/app/profile/unconfirmed-badge';
import { useMoveEntry } from '@/components/app/profile/use-move-entry';
import { SortableList } from '@/components/app/sortable-list';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { getLanguage } from '@/lib/language';
import { navItem } from '@/lib/nav';
import {
  EDITOR_SECTIONS,
  type EditorItem,
  type EditorSection,
  entrySubtitle,
  entryTitle,
  isEditorSection,
  neighbourOf,
  profileQuery,
} from '@/lib/profile';
import { workspaceStateQuery } from '@/lib/workspace';
import { cn } from 'cn';

const NEW = 'new';

export const Route = createFileRoute('/profile/$section')({
  validateSearch: (search): { item?: string } =>
    typeof search['item'] === 'string' ? { item: search['item'] } : {},
  params: {
    parse: ({ section }) => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's notFound API
      if (!isEditorSection(section)) throw notFound();
      return { section };
    },
  },
  component: ProfilePage,
});

const SECTIONS: Record<
  EditorSection,
  {
    icon: LucideIcon;
    label: (t: TFunction) => string;
    add: (t: TFunction) => string;
    emptyTitle: (t: TFunction) => string;
    emptyDescription: (t: TFunction) => string;
  }
> = {
  experience: {
    icon: BriefcaseIcon,
    label: (t) => t('profile.section.experience'),
    add: (t) => t('profile.add.experience'),
    emptyTitle: (t) => t('profile.none.experience'),
    emptyDescription: (t) => t('profile.none.experienceHint'),
  },
  education: {
    icon: GraduationCapIcon,
    label: (t) => t('profile.section.education'),
    add: (t) => t('profile.add.education'),
    emptyTitle: (t) => t('profile.none.education'),
    emptyDescription: (t) => t('profile.none.educationHint'),
  },
  projects: {
    icon: FolderGit2Icon,
    label: (t) => t('profile.section.projects'),
    add: (t) => t('profile.add.projects'),
    emptyTitle: (t) => t('profile.none.projects'),
    emptyDescription: (t) => t('profile.none.projectsHint'),
  },
};

function ProfilePage() {
  const { data: state } = useQuery(workspaceStateQuery);
  // The root route lets no page in the shell render without an open folder. The key starts afresh
  // when another workspace opens, so no form carries text over into it.
  return state?.status === 'open' ? (
    <Profile key={state.root} root={state.root} readOnly={state.readOnly !== null} />
  ) : null;
}

function Profile({ root, readOnly }: { root: string; readOnly: boolean }) {
  const { t } = useTranslation();
  const { section } = Route.useParams();
  const { data, isError } = useQuery(profileQuery(root));
  const title = navItem('/profile').label(t);

  // The last profile that could be read: if the file breaks while someone types, their text stays.
  const [good, setGood] = useState<MasterProfile | null>(null);
  const loaded = data?.outcome === 'loaded' ? data.profile : null;
  if (loaded && loaded !== good) setGood(loaded);
  const unreadable = data?.outcome === 'refused' && good !== null;
  const shown = loaded ?? (unreadable ? good : null);

  if (shown) {
    return (
      <ProfileEditorProvider root={root} profile={shown} readOnly={readOnly}>
        <PageHeader title={title} />
        <SaveStatus />
        {unreadable && (
          <p role="alert" className="text-feedback-warning-fg">
            {t('profile.status.unreadable')}
          </p>
        )}
        <Editor key={section} section={section} profile={shown} />
      </ProfileEditorProvider>
    );
  }
  return (
    <>
      <PageHeader title={title} />
      {isError ? (
        <p role="alert">{t('workspace.failed')}</p>
      ) : !data ? (
        <Skeleton className="h-64 w-full" />
      ) : data.outcome === 'refused' ? (
        <EmptyState
          icon={TriangleAlertIcon}
          title={t('profile.unreadable.title')}
          description={t('profile.unreadable.description')}
          action={
            <Link to="/repair" className={buttonVariants()}>
              {t('profile.unreadable.action')}
            </Link>
          }
        />
      ) : readOnly ? (
        <EmptyState
          icon={navItem('/profile').icon}
          title={t('profile.empty.title')}
          description={t('profile.empty.description')}
        />
      ) : (
        <StartProfile root={root} />
      )}
    </>
  );
}

/** What became of the last change: saving, saved, or why not. */
function SaveStatus() {
  const { t } = useTranslation();
  const { status, failure, retry } = useEditor();
  return (
    <div className="-my-4 flex min-h-7 items-center gap-3">
      <p role="status" className="text-caption text-muted-foreground">
        {!failure && status === 'saving' && t('profile.status.saving')}
        {!failure && status === 'saved' && t('profile.status.saved')}
      </p>
      {failure && (
        <div role="alert" className="flex items-center gap-3 text-feedback-warning-fg">
          {problemText(failure, t)}
          {(failure.code === 'failed' || failure.code === 'unreadable') && (
            <Button size="sm" variant="outline" onClick={retry}>
              {t('profile.status.retry')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function problemText(
  { code, inForm }: NonNullable<ReturnType<typeof useEditor>['failure']>,
  t: TFunction,
): string {
  switch (code) {
    case 'read-only':
      return t('profile.status.readOnly');
    case 'unreadable':
      return t('profile.status.unreadable');
    case 'not-found':
    case 'no-profile':
      return t('profile.status.gone');
    default:
      return inForm ? t('profile.status.failed') : t('workspace.failed');
  }
}

/** The element ids of the list's links, so the focus can move to one. */
const linkId = (id: string) => `profile-item-${id}`;

function Editor({ section, profile }: { section: EditorSection; profile: MasterProfile }) {
  const { t } = useTranslation();
  const { item: chosen } = Route.useSearch();
  const navigate = useNavigate();
  const { readOnly, mayLeave } = useEditor();
  const move = useMoveEntry({ section });
  /** The new item's form keeps its key when the item gets its id, so typing isn't interrupted. */
  const [draft, setDraft] = useState<{ n: number; id: string | null }>({ n: 0, id: null });

  const { icon, label, add, emptyTitle, emptyDescription } = SECTIONS[section];
  const items: EditorItem[] = profile[section];
  /** The item shown while none is chosen: it stays the one shown when the list is reordered. */
  const [first] = useState(items[0]?.id);
  const isNew = chosen === NEW && !readOnly;
  // Once stored, the draft's id is chosen a moment before the list has the item: it stays the draft,
  // not the fallback to the first item, which would take the form away under the person's hands.
  const isDraft = isNew || (draft.id !== null && chosen === draft.id);
  const item = isDraft
    ? items.find((each) => each.id === draft.id)
    : (items.find((each) => each.id === chosen) ??
      items.find((each) => each.id === first) ??
      items[0]);
  const now = t('profile.period.now');

  /** Shows an item without asking: nothing is unsaved, or the person said to discard it. */
  const show = (id: string | undefined, replace = false) =>
    navigate({
      to: '/profile/$section',
      params: { section },
      search: id === undefined ? {} : { item: id },
      replace,
      ignoreBlocker: true,
    });
  const addItem = async () => {
    if (!(await mayLeave())) return;
    setDraft((last) => ({ n: last.n + 1, id: null }));
    await show(NEW);
  };
  const addButton = readOnly ? null : (
    <Button size="sm" variant="outline" onClick={() => void addItem()}>
      <PlusIcon aria-hidden />
      {add(t)}
    </Button>
  );

  return (
    <div className="grid grid-cols-[175px_245px_minmax(0,1fr)] items-start gap-5 max-[1100px]:grid-cols-[230px_minmax(0,1fr)] max-[960px]:grid-cols-1">
      <SectionRail profile={profile} section={section} />

      {items.length === 0 && !isDraft ? (
        <div className="col-span-2 max-[1100px]:col-span-full">
          <EmptyState
            icon={icon}
            title={emptyTitle(t)}
            description={emptyDescription(t)}
            action={addButton}
          />
        </div>
      ) : (
        <>
          <section aria-label={label(t)} className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{label(t)}</h2>
              {addButton}
            </div>
            <SortableList
              entries={items.map((each) => ({
                id: each.id,
                name: entryTitle(each, getLanguage()),
                item: each,
              }))}
              label={label(t)}
              disabled={readOnly}
              onMove={move}
            >
              {({ id, name, item: each }, handle) => (
                <div
                  className={cn(
                    'flex items-center gap-1 rounded-lg border border-border bg-card p-1.5',
                    !each.provenance.verified && 'border-dashed border-input',
                    item?.id === id && 'border-foreground',
                  )}
                >
                  {handle}
                  <Link
                    id={linkId(id)}
                    to="/profile/$section"
                    params={{ section }}
                    search={{ item: id }}
                    aria-current={item?.id === id ? 'true' : undefined}
                    // The router marks every link to this page active; the choice is ours to mark.
                    activeProps={{ 'aria-current': item?.id === id ? 'true' : undefined }}
                    className="flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-md px-1.5 py-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="max-w-full font-medium break-words">{name}</span>
                    <span className="text-caption text-foreground-secondary">
                      {entrySubtitle(each, now)}
                    </span>
                    {!each.provenance.verified && <UnconfirmedBadge />}
                  </Link>
                </div>
              )}
            </SortableList>
          </section>

          <ItemDetail
            key={isDraft ? `draft-${String(draft.n)}` : item?.id}
            section={section}
            item={item}
            onCreated={(id) => {
              setDraft((last) => ({ ...last, id }));
              void show(id, true);
            }}
            onDuplicated={(id) => void show(id)}
            onDeleted={(id) => {
              const next = neighbourOf(items, id);
              void show(next, true).then(() => {
                // The dialog's button is gone with the item: the focus goes to the one shown now.
                requestAnimationFrame(() => {
                  if (next) document.getElementById(linkId(next))?.focus();
                });
              });
            }}
          />
        </>
      )}
    </div>
  );
}

/** The sections with their counts; below 1100 px a select, as German names need the room. */
function SectionRail({ profile, section }: { profile: MasterProfile; section: EditorSection }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const rows = EDITOR_SECTIONS.map((name) => ({
    name,
    text: t('profile.section.withCount', {
      section: SECTIONS[name].label(t),
      total: profile[name].length,
    }),
    unconfirmed: profile[name].filter((item) => !item.provenance.verified).length,
  }));
  return (
    <>
      <nav aria-label={t('profile.sections')} className="max-[1100px]:hidden">
        <ul className="flex flex-col gap-0.5">
          {rows.map(({ name, text, unconfirmed }) => (
            <li key={name}>
              <Link
                to="/profile/$section"
                params={{ section: name }}
                activeOptions={{ includeSearch: false }}
                className="flex items-center justify-between gap-2 rounded-md px-3 py-2 font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-muted"
              >
                {text}
                {unconfirmed > 0 && (
                  <Badge variant="outline" className="border-dashed border-input">
                    <span aria-hidden>{unconfirmed}</span>
                    <span className="sr-only">
                      {t('profile.unconfirmed.count', { count: unconfirmed })}
                    </span>
                  </Badge>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="col-span-full min-[1101px]:hidden">
        <Select
          items={rows.map(({ name, text }) => ({ value: name, label: text }))}
          value={section}
          onValueChange={(next) => {
            if (next) void navigate({ to: '/profile/$section', params: { section: next } });
          }}
        >
          <SelectTrigger aria-label={t('profile.sections')} className="w-full max-w-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {rows.map(({ name, text }) => (
              <SelectItem key={name} value={name}>
                {text}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </>
  );
}
