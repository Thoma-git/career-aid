// The app sidebar (IA §2, mock-up shell): brand, workspace card, nav groups, AI status.
// Below 900 px it collapses to icons; labels stay as screen-reader text, tooltips show them.
// English until M0.9 moves every string into i18next.
import { Link } from '@tanstack/react-router';
import { LaptopIcon } from 'lucide-react';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { NAV_GROUP_LABELS, NAV_ITEMS, type NavGroup, type NavItem } from '@/lib/nav';

import { KeyHint } from './key-hint';

const COLLAPSED = 'max-[900px]:sr-only';

function NavLink({ item }: { item: NavItem }) {
  const Icon = item.icon;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            to={item.to}
            activeOptions={{ exact: item.to === '/' }}
            className="flex items-center gap-2.5 rounded-md px-3 py-2 font-medium text-sidebar-foreground outline-none transition-colors duration-(--duration-fast) hover:bg-sidebar-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-sidebar-accent-foreground aria-[current=page]:shadow-raised max-[900px]:justify-center max-[900px]:p-2.5 [&[aria-current=page]>svg]:text-primary"
          />
        }
      >
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className={`flex-1 whitespace-nowrap ${COLLAPSED}`}>{item.label}</span>
      </TooltipTrigger>
      <TooltipContent side="right">
        {item.label}
        {item.shortcut && <KeyHint shortcut={item.shortcut} />}
      </TooltipContent>
    </Tooltip>
  );
}

const GROUPS: NavGroup[] = ['daily', 'material', 'insight', 'system'];

export function AppSidebar() {
  return (
    <aside className="flex w-(--layout-sidebar-width) flex-none flex-col gap-5 overflow-y-auto border-r border-sidebar-border bg-sidebar px-3 py-5 text-sidebar-foreground max-[900px]:w-(--layout-sidebar-collapsed-width) max-[900px]:items-center max-[900px]:px-2">
      <div className="flex items-center gap-2.5 px-1.5 text-[15px] font-semibold text-foreground max-[900px]:px-0">
        <span
          aria-hidden
          className="grid size-[26px] flex-none place-items-center rounded-sm bg-primary text-[13px] font-bold text-primary-foreground"
        >
          ca
        </span>
        <span className={COLLAPSED}>career-aid</span>
      </div>

      {/* WorkspaceSwitcher: its menu (and chevron), name and folder arrive with workspaces in M1 (decision 0023). */}
      <div className="flex w-full items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2.5 max-[900px]:w-auto max-[900px]:p-2">
        <span
          aria-hidden
          className="h-7 w-(--stroke-stripe-width) flex-none rounded-xs bg-workspace-indigo"
        />
        <span className={`min-w-0 flex-1 font-semibold text-foreground ${COLLAPSED}`}>
          No workspace open
        </span>
      </div>

      <nav aria-label="Main" className="flex w-full flex-col gap-4">
        {GROUPS.map((group) => {
          const items = NAV_ITEMS.filter((item) => item.group === group && item.inSidebar);
          const label = NAV_GROUP_LABELS[group];
          return (
            <div key={group}>
              {label && (
                <div
                  aria-hidden
                  className="px-3 pb-1 text-caption text-muted-foreground max-[900px]:hidden"
                >
                  {label}
                </div>
              )}
              <ul className="flex flex-col gap-0.5" aria-label={label ?? undefined}>
                {items.map((item) => (
                  <li key={item.id}>
                    <NavLink item={item} />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>

      <AiStatus localOnly={false} />
    </aside>
  );
}

/**
 * Sidebar bottom (components.md `AiStatus`). Until Settings → AI exists (M2) it says "AI off" and
 * links nowhere; the "Local only" badge shows while Keep my data on this device is on (spec §14).
 */
export function AiStatus({ localOnly }: { localOnly: boolean }) {
  return (
    <div className="mt-auto grid justify-items-start gap-1.5 px-1.5 text-caption text-foreground-secondary max-[900px]:justify-items-center max-[900px]:px-0">
      {localOnly && <LocalOnlyBadge />}
      <span className={COLLAPSED}>AI off</span>
    </div>
  );
}

function LocalOnlyBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-feedback-local-border bg-feedback-local-bg px-2 py-0.5 text-badge text-feedback-local-fg">
      <LaptopIcon aria-hidden className="size-3.5" />
      <span className={COLLAPSED}>Local only</span>
    </span>
  );
}
