// The profile editor (IA #17, wireframe 17, spec §6, decision 0046): the sections, the items of one,
// and the chosen item. `?item=` holds the choice, so back and links lead to it; `new` is an item not
// stored yet.
import type { MasterProfile, ProfileSection } from '@career-aid/core';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, notFound, useNavigate } from '@tanstack/react-router';
import { PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { ProfileEditorProvider, useEditor } from '@/components/app/profile/editor-context';
import { HintLine } from '@/components/app/profile/hint-line';
import { ItemDetail } from '@/components/app/profile/item-detail';
import {
  GRID,
  PageRail,
  SaveStatus,
  UnreadableState,
  WIDE,
} from '@/components/app/profile/page-frame';
import { PersonDetail } from '@/components/app/profile/person-detail';
import { StartProfile } from '@/components/app/profile/start-profile';
import { UnconfirmedBadge } from '@/components/app/profile/unconfirmed-badge';
import { useKept } from '@/components/app/profile/use-kept';
import { useMoveEntry } from '@/components/app/profile/use-move-entry';
import { SortableList } from '@/components/app/sortable-list';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { getLanguage } from '@/lib/language';
import { navItem } from '@/lib/nav';
import { neighbourOf, type ProfileItem } from '@/lib/profile';
import { isProfilePage, PROFILE_PAGES, type ProfilePageName } from '@/lib/profile-pages';
import { profileQuery } from '@/lib/profile-query';
import { sectionDef } from '@/lib/profile-sections';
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

  const loaded = data?.outcome === 'loaded' ? data.profile : null;
  const { shown, unreadable } = useKept(loaded, data?.outcome === 'refused');

  if (shown) {
    return (
      <ProfileEditorProvider root={root} profile={shown} readOnly={readOnly}>
        <PageHeader title={title} />
        <ProfileStatus />
        {unreadable && (
          <p role="alert" className="text-feedback-warning-fg">
            {t('profile.status.unreadable', { file: 'profile.yaml' })}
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
      ) : (
        <div className={GRID}>
          <PageRail profile={null} page={section} />
          <div className={WIDE}>
            {data.outcome === 'refused' ? (
              <UnreadableState title={t('profile.unreadable.title')} />
            ) : readOnly ? (
              <EmptyState
                icon={navItem('/profile').icon}
                title={t('profile.empty.title')}
                description={t('profile.empty.description')}
              />
            ) : (
              <StartProfile root={root} />
            )}
          </div>
        </div>
      )}
    </>
  );
}

function ProfileStatus() {
  const { t } = useTranslation();
  return (
    <SaveStatus
      state={useEditor()}
      unreadable={t('profile.status.unreadable', { file: 'profile.yaml' })}
    />
  );
}

/** The element ids of the list's links, so the focus can move to one. */
const linkId = (id: string) => `profile-item-${id}`;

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
