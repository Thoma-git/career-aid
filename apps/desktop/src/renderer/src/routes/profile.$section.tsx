// The profile editor (IA #17, wireframe 17, spec §6, decision 0046): the sections, the items of one,
// and the chosen item. `?item=` holds the choice, so back and links lead to it; `new` is an item not
// stored yet.
import type { MasterProfile, ProfileSection } from '@career-aid/core';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/react-router';
import { PlusIcon, TriangleAlertIcon } from 'lucide-react';
import { useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { ProfileEditorProvider, useEditor } from '@/components/app/profile/editor-context';
import { HintLine } from '@/components/app/profile/hint-line';
import { ItemDetail } from '@/components/app/profile/item-detail';
import { PersonDetail } from '@/components/app/profile/person-detail';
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
import { neighbourOf, type ProfileItem } from '@/lib/profile';
import {
  isProfilePage,
  PAGE_NAMES,
  PROFILE_PAGES,
  type ProfilePageName,
} from '@/lib/profile-pages';
import { profileQuery, unconfirmedIn } from '@/lib/profile-query';
import { pageLabel, sectionDef } from '@/lib/profile-sections';
import { workspaceStateQuery } from '@/lib/workspace';
import { cn } from 'cn';

const NEW = 'new';

export const Route = createFileRoute('/profile/$section')({
  validateSearch: (search): { item?: string } =>
    typeof search['item'] === 'string' ? { item: search['item'] } : {},
  params: {
    parse: ({ section }) => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's notFound API
      if (!isProfilePage(section)) throw notFound();
      return { section };
    },
  },
  component: ProfilePage,
});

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
        <div className={GRID}>
          <PageRail profile={shown} page={section} />
          {section === 'personal' ? (
            <div className={WIDE}>
              <PersonDetail />
            </div>
          ) : (
            <Editor key={section} page={section} profile={shown} />
          )}
        </div>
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

const GRID =
  'grid grid-cols-[175px_245px_minmax(0,1fr)] items-start gap-5 max-[1100px]:grid-cols-[230px_minmax(0,1fr)] max-[960px]:grid-cols-1';
/** The room of the list and the detail together. */
const WIDE = 'col-span-2 min-w-0 max-[1100px]:col-span-full';

function Editor({
  page,
  profile,
}: {
  page: Exclude<ProfilePageName, 'personal'>;
  profile: MasterProfile;
}) {
  const { t } = useTranslation();
  const { item: chosen } = Route.useSearch();
  const navigate = useNavigate();
  const { readOnly, mayLeave } = useEditor();
  const sections: readonly ProfileSection[] = PROFILE_PAGES[page];
  /** The new item's form keeps its key when the item gets its id, so typing isn't interrupted. */
  const [draft, setDraft] = useState<{ n: number; id: string | null; section: ProfileSection }>({
    n: 0,
    id: null,
    section: PROFILE_PAGES[page][0],
  });

  const entries = sections.flatMap((section) =>
    (profile[section] as ProfileItem[]).map((item) => ({ section, item })),
  );
  const find = (id: string | null | undefined) => entries.find(({ item }) => item.id === id);
  /** The item shown while none is chosen: it stays the one shown when the list is reordered. */
  const [first] = useState(entries[0]?.item.id);
  const isNew = chosen === NEW && !readOnly;
  // Once stored, the draft's id is chosen a moment before the list has the item: it stays the draft,
  // not the fallback to the first item, which would take the form away under the person's hands.
  const isDraft = isNew || (draft.id !== null && chosen === draft.id);
  const shown = isDraft
    ? { section: draft.section, item: find(draft.id)?.item }
    : (find(chosen) ?? find(first) ?? entries[0]);

  /** Shows an item without asking: nothing is unsaved, or the person said to discard it. */
  const show = (id: string | undefined, replace = false) =>
    navigate({
      to: '/profile/$section',
      params: { section: page },
      search: id === undefined ? {} : { item: id },
      replace,
      ignoreBlocker: true,
    });
  const addItem = async (section: ProfileSection) => {
    if (!(await mayLeave())) return;
    setDraft((last) => ({ n: last.n + 1, id: null, section }));
    await show(NEW);
  };
  const addButton = (section: ProfileSection) =>
    readOnly ? null : (
      <Button key={section} size="sm" variant="outline" onClick={() => void addItem(section)}>
        <PlusIcon aria-hidden />
        {sectionDef(section).add(t)}
      </Button>
    );

  if (!shown) {
    const { icon, emptyTitle, emptyHint } = sectionDef(PROFILE_PAGES[page][0]);
    return (
      <div className={WIDE}>
        <EmptyState
          icon={icon}
          title={emptyTitle(t)}
          description={emptyHint(t)}
          action={
            readOnly ? null : (
              <div className="flex flex-wrap justify-center gap-2">{sections.map(addButton)}</div>
            )
          }
        />
      </div>
    );
  }
  return (
    <>
      <div className="flex min-w-0 flex-col gap-6">
        {sections.map((section) => (
          <SectionList
            key={section}
            page={page}
            section={section}
            items={profile[section]}
            shownId={shown.item?.id}
            addButton={addButton(section)}
          />
        ))}
      </div>
      <ItemDetail
        key={isDraft ? `draft-${String(draft.n)}` : shown.item?.id}
        section={shown.section}
        item={shown.item}
        onCreated={(id) => {
          setDraft((last) => ({ ...last, id }));
          void show(id, true);
        }}
        onDuplicated={(id) => void show(id)}
        onDeleted={(id) => {
          const next = neighbourOf(profile[shown.section], id);
          void show(next, true).then(() => {
            // The dialog's button is gone with the item: the focus goes to the one shown now.
            requestAnimationFrame(() => {
              if (next) document.getElementById(linkId(next))?.focus();
            });
          });
        }}
      />
    </>
  );
}

/** One section's items, to choose from and to reorder. */
function SectionList({
  page,
  section,
  items,
  shownId,
  addButton,
}: {
  page: ProfilePageName;
  section: ProfileSection;
  items: ProfileItem[];
  shownId: string | undefined;
  addButton: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { readOnly } = useEditor();
  const move = useMoveEntry({ section });
  const { label, emptyTitle, title, subtitle } = sectionDef(section);
  const lang = getLanguage();
  return (
    <section aria-label={label(t)} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{label(t)}</h2>
        {addButton}
      </div>
      {items.length === 0 && <p className="text-muted-foreground">{emptyTitle(t)}</p>}
      <SortableList
        entries={items.map((item) => ({ id: item.id, name: title(item, lang), item }))}
        label={label(t)}
        disabled={readOnly}
        onMove={move}
      >
        {({ id, name, item }, handle) => {
          const more = subtitle(item, t, lang);
          return (
            <div
              className={cn(
                'flex items-center gap-1 rounded-lg border border-border bg-card p-1.5',
                !item.provenance.verified && 'border-dashed border-input',
                shownId === id && 'border-foreground',
              )}
            >
              {handle}
              <Link
                id={linkId(id)}
                to="/profile/$section"
                params={{ section: page }}
                search={{ item: id }}
                aria-current={shownId === id ? 'true' : undefined}
                // The router marks every link to this page active; the choice is ours to mark.
                activeProps={{ 'aria-current': shownId === id ? 'true' : undefined }}
                className="flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-md px-1.5 py-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="max-w-full font-medium break-words">{name}</span>
                {more && (
                  <span className="max-w-full text-caption break-words text-foreground-secondary">
                    {more}
                  </span>
                )}
                {!item.provenance.verified && <UnconfirmedBadge />}
                {'evidence' in item && item.evidence.length === 0 && (
                  <HintLine>{t('profile.evidence.none')}</HintLine>
                )}
              </Link>
            </div>
          );
        }}
      </SortableList>
    </section>
  );
}

/** The pages with their counts; below 1100 px a select, as German names need the room. */
function PageRail({ profile, page }: { profile: MasterProfile; page: ProfilePageName }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const rows = PAGE_NAMES.map((name) => {
    const items = PROFILE_PAGES[name].flatMap((section): ProfileItem[] => profile[section]);
    const label = pageLabel(name, t);
    return {
      name,
      text:
        name === 'personal'
          ? label
          : t('profile.section.withCount', { section: label, total: items.length }),
      empty: name !== 'personal' && items.length === 0,
      unconfirmed: unconfirmedIn(items),
    };
  });
  return (
    <>
      <nav aria-label={t('profile.sections')} className="max-[1100px]:hidden">
        <ul className="flex flex-col gap-0.5">
          {rows.map(({ name, text, empty, unconfirmed }) => (
            <li key={name}>
              <Link
                to="/profile/$section"
                params={{ section: name }}
                activeOptions={{ includeSearch: false }}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-md px-3 py-2 font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-muted',
                  empty && 'font-normal text-foreground-secondary',
                )}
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
          value={page}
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
