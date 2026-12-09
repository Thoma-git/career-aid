// The sidebar map (IA §2): order, groups, routes and shortcuts. The palette, the shortcut handler
// and the placeholder pages read it too, so a place has one name, icon and key everywhere.
// English until M0.9 moves every string into i18next.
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

import type { FileRoutesByTo } from '../routeTree.gen';

/** A route of the app; checked against the generated route tree. */
export type NavPath = keyof FileRoutesByTo;

export interface NavItem {
  label: string;
  to: NavPath;
  icon: LucideIcon;
  /** The key pressed with Ctrl (⌘ on macOS). */
  shortcut?: string;
  /** Repair Center shows only while issues exist (IA §2); with none yet, never. */
  hidden?: true;
  /** Current only on this exact route; others stay current on their detail pages (IA §3). */
  exact?: true;
}

/** Sidebar groups in order; only Material has a heading (IA §2). */
export const NAV_GROUPS: { label?: string; items: NavItem[] }[] = [
  {
    items: [
      { label: 'Home', to: '/', icon: HouseIcon, shortcut: '1', exact: true },
      { label: 'Inbox', to: '/inbox', icon: InboxIcon, shortcut: '2' },
      { label: 'Tracker', to: '/tracker', icon: SquareKanbanIcon, shortcut: '3' },
    ],
  },
  {
    label: 'Material',
    items: [
      { label: 'Profile', to: '/profile', icon: UserRoundIcon, shortcut: '4' },
      { label: 'CVs', to: '/cvs', icon: FileTextIcon, shortcut: '5' },
      { label: 'Letters', to: '/letters', icon: PenLineIcon, shortcut: '6' },
      { label: 'Documents', to: '/documents', icon: FolderIcon, shortcut: '7' },
    ],
  },
  { items: [{ label: 'Statistics', to: '/statistics', icon: ChartColumnIcon, shortcut: '8' }] },
  {
    items: [
      { label: 'Repair Center', to: '/repair', icon: WrenchIcon, hidden: true },
      { label: 'Settings', to: '/settings', icon: SettingsIcon, shortcut: ',' },
    ],
  },
];

export const NAV_ITEMS: readonly NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

export function navItem(to: NavPath): NavItem {
  const item = NAV_ITEMS.find((nav) => nav.to === to);
  if (!item) throw new Error(`No nav item for ${to}`);
  return item;
}
