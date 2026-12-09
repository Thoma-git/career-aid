import { createFileRoute, Link, Outlet } from '@tanstack/react-router';

import { PageHeader } from '@/components/app/page-header';

// English until M0.9 moves every string into i18next. IA §4 #29 lists nine pages; the others
// arrive with their milestones (Workspaces in M1, AI in M2, …), decision 0023.
export const Route = createFileRoute('/settings')({ component: Settings });

const PAGES = [
  { to: '/settings/appearance', label: 'Appearance' },
  { to: '/settings/about', label: 'About' },
] as const;

function Settings() {
  return (
    <>
      <PageHeader title="Settings" />
      <div className="flex gap-8 max-[900px]:flex-col max-[900px]:gap-4">
        <nav aria-label="Settings" className="w-44 flex-none max-[900px]:w-auto">
          <ul className="flex flex-col gap-0.5 max-[900px]:flex-row">
            {PAGES.map((page) => (
              <li key={page.to}>
                <Link
                  to={page.to}
                  className="block rounded-md px-3 py-2 font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-muted aria-[current=page]:text-foreground"
                >
                  {page.label}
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
