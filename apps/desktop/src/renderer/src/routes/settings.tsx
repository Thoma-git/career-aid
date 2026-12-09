import { createFileRoute, Link, Outlet } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { PageHeader } from '@/components/app/page-header';
import { navItem } from '@/lib/nav';

// IA §4 #29 lists nine pages; the others
// arrive with their milestones (Workspaces in M1, AI in M2, …), decision 0023.
export const Route = createFileRoute('/settings')({ component: Settings });

const PAGES = [
  { to: '/settings/language', label: (t: TFunction) => t('settings.language') },
  { to: '/settings/appearance', label: (t: TFunction) => t('settings.appearance') },
  { to: '/settings/about', label: (t: TFunction) => t('settings.about') },
] as const;

function Settings() {
  const { t } = useTranslation();
  const title = navItem('/settings').label(t);
  return (
    <>
      <PageHeader title={title} />
      <div className="flex gap-8 collapsed:flex-col collapsed:gap-4">
        <nav aria-label={title} className="w-44 flex-none collapsed:w-auto">
          <ul className="flex flex-col gap-0.5 collapsed:flex-row">
            {PAGES.map((page) => (
              <li key={page.to}>
                <Link
                  to={page.to}
                  className="block rounded-md px-3 py-2 font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-muted aria-[current=page]:text-foreground"
                >
                  {page.label(t)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 flex-1">
          <Outlet />
        </div>
      </div>
    </>
  );
}
