// Global shortcuts (IA §5): Ctrl/⌘ K opens the palette, Ctrl/⌘ 1–8 and Ctrl/⌘ , go to a place.
import { NAV_ITEMS, type NavPath } from './nav';

export type ShortcutAction = { kind: 'palette' } | { kind: 'go'; to: NavPath };

export const PALETTE_KEY = 'K';

interface KeyPress {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export const isMacPlatform = (): boolean => /Mac/i.test(navigator.userAgent);

/** What a key press asks for, or undefined when it isn't one of the app's shortcuts. */
export function shortcutAction(event: KeyPress, isMac: boolean): ShortcutAction | undefined {
  const mod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!mod || event.altKey || event.shiftKey) return undefined;
  const key = event.key.toUpperCase();
  if (key === PALETTE_KEY) return { kind: 'palette' };
  const item = NAV_ITEMS.find((nav) => nav.shortcut === key);
  return item ? { kind: 'go', to: item.to } : undefined;
}

/** The keys to show for a shortcut: ["Ctrl", "K"], or ["⌘", "K"] on macOS. */
export function shortcutKeys(key: string, isMac: boolean): string[] {
  return [isMac ? '⌘' : 'Ctrl', key];
}
