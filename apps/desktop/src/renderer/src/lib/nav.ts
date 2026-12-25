// The sidebar map (IA §2): order, groups, routes and shortcuts. The palette, the shortcut handler
// and the placeholder pages read it too, so a place has one name, icon and key everywhere.
import {
  ChartColumnIcon,
  FileTextIcon,
  FolderIcon,
  HouseIcon,
  InboxIcon,
  type LucideIcon,
  PenLineIcon,
  SettingsIcon,
  SquareKanbanIcon,
  UserRoundIcon,
  WrenchIcon,
} from 'lucide-react';

import type { TFunction } from 'i18next';

import type { FileRoutesByTo } from '../routeTree.gen';

/** A route of the app; checked against the generated route tree. */
export type NavPath = keyof FileRoutesByTo;

/** A translated text, written as a t() call so i18next-cli finds the key (decision 0024). */
export type Label = (t: TFunction) => string;

export interface NavItem {
  label: Label;
  to: NavPath;
  icon: LucideIcon;
  /** The key pressed with Ctrl (⌘ on macOS). */
  shortcut?: string;
  /** In the sidebar only while the open folder has issues, with their count (IA §2); the palette always lists it. */
  issueCount?: true;
  /** Shows how many profile entries wait to be confirmed, while there are any (IA §2). */
  unconfirmedCount?: true;
  /** Current only on this exact route; others stay current on their detail pages (IA §3). */
  exact?: true;
}

/** Sidebar groups in order; only Material has a heading (IA §2). */
export const NAV_GROUPS: { label?: Label; items: NavItem[] }[] = [
  {
    items: [
      { label: (t) => t('nav.home'), to: '/', icon: HouseIcon, shortcut: '1', exact: true },
      { label: (t) => t('nav.inbox'), to: '/inbox', icon: InboxIcon, shortcut: '2' },
      { label: (t) => t('nav.tracker'), to: '/tracker', icon: SquareKanbanIcon, shortcut: '3' },
    ],
  },
  {
    label: (t) => t('nav.material'),
    items: [
      {
        label: (t) => t('nav.profile'),
        to: '/profile',
        icon: UserRoundIcon,
        shortcut: '4',
        unconfirmedCount: true,
      },
      { label: (t) => t('nav.cvs'), to: '/cvs', icon: FileTextIcon, shortcut: '5' },
      { label: (t) => t('nav.letters'), to: '/letters', icon: PenLineIcon, shortcut: '6' },
      { label: (t) => t('nav.documents'), to: '/documents', icon: FolderIcon, shortcut: '7' },
    ],
  },
  {
    items: [
      {
        label: (t) => t('nav.statistics'),
        to: '/statistics',
        icon: ChartColumnIcon,
        shortcut: '8',
      },
    ],
  },
  {
    items: [
      { label: (t) => t('nav.repair'), to: '/repair', icon: WrenchIcon, issueCount: true },
      { label: (t) => t('nav.settings'), to: '/settings', icon: SettingsIcon, shortcut: ',' },
    ],
  },
];

export const NAV_ITEMS: readonly NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

export function navItem(to: NavPath): NavItem {
  const item = NAV_ITEMS.find((nav) => nav.to === to);
  if (!item) throw new Error(`No nav item for ${to}`);
  return item;
}

/**
 * Settings pages in spec §15 order; /settings opens on the first until Workspaces exists (M1).
 * IA §4 #29 lists nine; the others arrive with their milestones (decisions 0023, 0024).
 */
export const SETTINGS_PAGES = [
  { to: '/settings/workspaces', label: (t) => t('settings.workspaces') },
  { to: '/settings/language', label: (t) => t('settings.language') },
  { to: '/settings/appearance', label: (t) => t('settings.appearance') },
  { to: '/settings/about', label: (t) => t('settings.about') },
] as const satisfies readonly { to: NavPath; label: Label }[];
