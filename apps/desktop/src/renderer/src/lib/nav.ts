// The sidebar map (IA §2): order, groups, routes and shortcuts. The palette and the shortcut
// handler read it too, so a place has one name and one key everywhere (principle 6).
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

/** The routes the sidebar names; the Link components check them against the route tree. */
export type NavPath =
  | '/'
  | '/inbox'
  | '/tracker'
  | '/profile'
  | '/cvs'
  | '/letters'
  | '/documents'
  | '/statistics'
  | '/repair'
  | '/settings';

export type NavGroup = 'daily' | 'material' | 'insight' | 'system';

export interface NavItem {
  id: string;
  label: string;
  to: NavPath;
  icon: LucideIcon;
  group: NavGroup;
  /** The key pressed with Ctrl (⌘ on macOS). */
  shortcut?: string;
  /** Repair Center shows only while issues exist (IA §2); with none yet, never. */
  inSidebar: boolean;
}

export const NAV_GROUP_LABELS: Record<NavGroup, string | null> = {
  daily: null,
  material: 'Material',
  insight: null,
  system: null,
};

export const NAV_ITEMS: readonly NavItem[] = [
  {
    id: 'home',
    label: 'Home',
    to: '/',
    icon: HouseIcon,
    group: 'daily',
    shortcut: '1',
    inSidebar: true,
  },
  {
    id: 'inbox',
    label: 'Inbox',
    to: '/inbox',
    icon: InboxIcon,
    group: 'daily',
    shortcut: '2',
    inSidebar: true,
  },
  {
    id: 'tracker',
    label: 'Tracker',
    to: '/tracker',
    icon: SquareKanbanIcon,
    group: 'daily',
    shortcut: '3',
    inSidebar: true,
  },
  {
    id: 'profile',
    label: 'Profile',
    to: '/profile',
    icon: UserRoundIcon,
    group: 'material',
    shortcut: '4',
    inSidebar: true,
  },
  {
    id: 'cvs',
    label: 'CVs',
    to: '/cvs',
    icon: FileTextIcon,
    group: 'material',
    shortcut: '5',
    inSidebar: true,
  },
  {
    id: 'letters',
    label: 'Letters',
    to: '/letters',
    icon: PenLineIcon,
    group: 'material',
    shortcut: '6',
    inSidebar: true,
  },
  {
    id: 'documents',
    label: 'Documents',
    to: '/documents',
    icon: FolderIcon,
    group: 'material',
    shortcut: '7',
    inSidebar: true,
  },
  {
    id: 'statistics',
    label: 'Statistics',
    to: '/statistics',
    icon: ChartColumnIcon,
    group: 'insight',
    shortcut: '8',
    inSidebar: true,
  },
  {
    id: 'repair',
    label: 'Repair Center',
    to: '/repair',
    icon: WrenchIcon,
    group: 'system',
    inSidebar: false,
  },
  {
    id: 'settings',
    label: 'Settings',
    to: '/settings',
    icon: SettingsIcon,
    group: 'system',
    shortcut: ',',
    inSidebar: true,
  },
];
