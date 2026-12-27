// What every page under Profile has around its content: the list of pages, and what became of the
// last change.
import type { MasterProfile } from '@career-aid/core';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { TriangleAlertIcon } from 'lucide-react';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/app/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Label } from '@/lib/nav';
import type { ProfileItem } from '@/lib/profile';
import {
  isProfilePage,
  PAGE_NAMES,
  PROFILE_PAGES,
  type ProfilePageName,
  SEARCH_PAGES,
  type SearchPageName,
} from '@/lib/profile-pages';
import { unconfirmedIn } from '@/lib/profile-query';
import { pageLabel } from '@/lib/profile-sections';
import { cn } from 'cn';
import { workspaceStateQuery } from '@/lib/workspace';

import type { SaveState } from './use-saver';

export const GRID =
  'grid grid-cols-[175px_245px_minmax(0,1fr)] items-start gap-5 max-[1100px]:grid-cols-[230px_minmax(0,1fr)] max-[960px]:grid-cols-1';
/** The room of the list and the detail together. */
export const WIDE = 'col-span-2 min-w-0 max-[1100px]:col-span-full';

/** What became of the last change: saving, saved, or why not. */
export function SaveStatus({
  state: { status, failure, retry },
  unreadable,
}: {
  state: SaveState;
  /** Said when the file can't be read any more. */
  unreadable: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="-my-4 flex min-h-7 items-center gap-3">
      <p role="status" className="text-caption text-muted-foreground">
        {!failure && status === 'saving' && t('profile.status.saving')}
        {!failure && status === 'saved' && t('profile.status.saved')}
      </p>
      {failure && (
        <div role="alert" className="flex items-center gap-3 text-feedback-warning-fg">
          {failure.code === 'unreadable' ? unreadable : problemText(failure, t)}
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

function problemText({ code, inForm }: NonNullable<SaveState['failure']>, t: TFunction): string {
  switch (code) {
    case 'read-only':
      return t('profile.status.readOnly');
    case 'not-found':
    case 'no-profile':
      return t('profile.status.gone');
    default:
      return inForm ? t('profile.status.failed') : t('workspace.failed');
  }
}

/** The page's file can't be read, and the Repair Center has it. */
export function UnreadableState({ title }: { title: string }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={TriangleAlertIcon}
      title={title}
      description={t('profile.unreadable.description')}
      action={
        <Link to="/repair" className={buttonVariants()}>
          {t('profile.unreadable.action')}
        </Link>
      }
    />
  );
}

const SEARCH_PAGE_LABELS: Record<SearchPageName, Label> = {
  criteria: (t) => t('criteria.title'),
  'writing-style': (t) => t('writingStyle.title'),
};
const SEARCH_ROUTES = {
  criteria: '/profile/criteria',
  'writing-style': '/profile/writing-style',
} as const satisfies Record<SearchPageName, string>;

const LINK =
  'flex items-center justify-between gap-2 rounded-md px-3 py-2 font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-muted';

/** The pages with their counts; below 1100 px a select, as German names need the room. */
export function PageRail({
  profile,
  page,
}: {
  /** Null while there is none to count. */
  profile: MasterProfile | null;
  page: ProfilePageName | SearchPageName;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const rows = PAGE_NAMES.map((name) => {
    const items = profile
      ? PROFILE_PAGES[name].flatMap((section): ProfileItem[] => profile[section])
      : [];
    const label = pageLabel(name, t);
    return {
      name,
      text:
        name === 'personal' || !profile
          ? label
          : t('profile.section.withCount', { section: label, total: items.length }),
      empty: name !== 'personal' && items.length === 0,
      unconfirmed: unconfirmedIn(items),
    };
  });
  const options = [
    ...rows.map(({ name, text }) => ({ value: name, label: text })),
    ...SEARCH_PAGES.map((name) => ({ value: name, label: SEARCH_PAGE_LABELS[name](t) })),
  ];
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
                className={cn(LINK, empty && 'font-normal text-foreground-secondary')}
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
        <ul className="mt-3 flex flex-col gap-0.5 border-t border-border pt-3">
          {SEARCH_PAGES.map((name) => (
            <li key={name}>
              <Link to={SEARCH_ROUTES[name]} className={LINK}>
                {SEARCH_PAGE_LABELS[name](t)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="col-span-full min-[1101px]:hidden">
        <Select
          items={options}
          value={page}
          onValueChange={(next) => {
            if (!next) return;
            if (isProfilePage(next)) {
              void navigate({ to: '/profile/$section', params: { section: next } });
            } else {
              void navigate({ to: SEARCH_ROUTES[next] });
            }
          }}
        >
          <SelectTrigger aria-label={t('profile.sections')} className="w-full max-w-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {options.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </>
  );
}

/**
 * The page's content for the open folder. The root route shows no page without one. The key starts
 * afresh when another workspace opens, so no form carries text over into it.
 */
export function OpenFolder({
  children,
}: {
  children: (folder: { root: string; readOnly: boolean }) => React.ReactNode;
}) {
  const { data: state } = useQuery(workspaceStateQuery);
  return state?.status === 'open' ? (
    <Fragment key={state.root}>
      {children({ root: state.root, readOnly: state.readOnly !== null })}
    </Fragment>
  ) : null;
}
