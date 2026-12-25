// The app sidebar (IA §2, mock-up shell): brand, workspace card, nav groups, AI status.
// Below 900 px it collapses to icons; labels stay as screen-reader text, tooltips show them.
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { BotOffIcon, LaptopIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import { APP_MONOGRAM, APP_NAME } from '@/lib/app-name';
import { NAV_GROUPS, type NavItem } from '@/lib/nav';
import { profileQuery, unconfirmedTotal } from '@/lib/profile-query';
import { issueTotal } from '@/lib/repair';
import { workspaceStateQuery } from '@/lib/workspace';

import { KeyHint } from './key-hint';
import { WorkspaceSwitcher } from './workspace-switcher';

const COLLAPSED = 'collapsed:sr-only';

/** `badge`: things there that need action (IA §2), a number shown beside the label and its meaning. */
function NavLink({
  item,
  badge,
}: {
  item: NavItem;
  badge?: { count: number; meaning: string } | undefined;
}) {
  const { t } = useTranslation();
  const Icon = item.icon;
  const label = item.label(t);
  const hasBadge = badge !== undefined && badge.count > 0;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            to={item.to}
            activeOptions={{ exact: item.exact ?? false }}
            className="flex items-center gap-2.5 rounded-md px-3 py-2 font-medium text-sidebar-foreground outline-none transition-colors duration-(--duration-fast) hover:bg-sidebar-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-sidebar-accent-foreground aria-[current=page]:shadow-raised collapsed:justify-center collapsed:p-2.5 [&[aria-current=page]>svg]:text-primary"
          />
        }
      >
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className={`flex-1 whitespace-nowrap ${COLLAPSED}`}>{label}</span>
        {hasBadge && (
          <Badge variant="secondary" className={COLLAPSED}>
            <span aria-hidden>{badge.count}</span>
            <span className="sr-only">{badge.meaning}</span>
          </Badge>
        )}
      </TooltipTrigger>
      <TooltipContent side="right">
        {label}
        {hasBadge && ` · ${String(badge.count)}`}
        {item.shortcut && <KeyHint shortcut={item.shortcut} />}
      </TooltipContent>
    </Tooltip>
  );
}

export function AppSidebar() {
  const { t } = useTranslation();
  const { data } = useQuery(workspaceStateQuery);
  const issues = issueTotal(data);
  const root = data?.status === 'open' ? data.root : null;
  const { data: profile } = useQuery({ ...profileQuery(root ?? ''), enabled: root !== null });
  const unconfirmed = unconfirmedTotal(profile);
  const badges = {
    issues: { count: issues, meaning: t('repair.left', { count: issues }) },
    unconfirmed: {
      count: unconfirmed,
      meaning: t('profile.unconfirmed.count', { count: unconfirmed }),
    },
  };
  return (
    <aside className="flex w-(--layout-sidebar-width) flex-none flex-col gap-5 overflow-y-auto border-r border-sidebar-border bg-sidebar px-3 py-5 text-sidebar-foreground collapsed:w-(--layout-sidebar-collapsed-width) collapsed:items-center collapsed:px-2">
      <div className="flex items-center gap-2.5 px-1.5 text-card-title text-foreground collapsed:px-0">
        <span
          aria-hidden
          className="grid size-[26px] flex-none place-items-center rounded-sm bg-primary text-badge text-primary-foreground"
        >
          {APP_MONOGRAM}
        </span>
        <span className={COLLAPSED}>{APP_NAME}</span>
      </div>

      <WorkspaceSwitcher />

      <nav aria-label={t('nav.label')} className="flex w-full flex-col gap-4">
        {NAV_GROUPS.map(({ label, items }, index) => (
          // The groups never change order, so their position is their identity.
          <div key={index}>
            {label && (
              <div
                aria-hidden
                className="px-3 pb-1 text-caption text-muted-foreground collapsed:hidden"
              >
                {label(t)}
              </div>
            )}
            <ul className="flex flex-col gap-0.5" aria-label={label?.(t)}>
              {items
                .filter((item) => item.badge !== 'issues' || issues > 0)
                .map((item) => (
                  <li key={item.to}>
                    <NavLink item={item} badge={item.badge && badges[item.badge]} />
                  </li>
                ))}
            </ul>
          </div>
        ))}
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
  const { t } = useTranslation();
  return (
    <div className="mt-auto grid justify-items-start gap-1.5 px-1.5 text-caption text-foreground-secondary collapsed:justify-items-center collapsed:px-0">
      {localOnly && <LocalOnlyBadge />}
      <Tooltip>
        <TooltipTrigger
          // Collapsed, the icon stays and the tooltip names it; the label stays for screen readers.
          render={<span className="inline-flex items-center gap-1.5" />}
        >
          <BotOffIcon aria-hidden className="size-3.5" />
          <span className={COLLAPSED}>{t('sidebar.aiOff')}</span>
        </TooltipTrigger>
        <TooltipContent side="right" className="not-collapsed:hidden">
          {t('sidebar.aiOff')}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

function LocalOnlyBadge() {
  const { t } = useTranslation();
  return (
    <Badge
      variant="outline"
      className="border-feedback-local-border bg-feedback-local-bg text-feedback-local-fg"
    >
      <LaptopIcon aria-hidden />
      <span className={COLLAPSED}>{t('sidebar.localOnly')}</span>
    </Badge>
  );
}
