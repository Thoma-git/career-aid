// Global shortcuts (IA §5): Ctrl/⌘ K opens the palette, Ctrl/⌘ 1–8 and Ctrl/⌘ , go to a place.
import { NAV_ITEMS, type NavPath } from './nav';

export type ShortcutAction = { kind: 'palette' } | { kind: 'go'; to: NavPath };

export const PALETTE_KEY = 'K';

interface KeyPress {
  key: string;
  /** The physical key: digits match on it, so Ctrl 1–8 work on layouts where 1 needs Shift. */
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** Worked out once: shortcuts use ⌘ on macOS, Ctrl elsewhere. */
export const IS_MAC = typeof navigator !== 'undefined' && /Mac/i.test(navigator.userAgent);

/** What a key press asks for, or undefined when it isn't one of the app's shortcuts. */
export function shortcutAction(event: KeyPress, isMac: boolean): ShortcutAction | undefined {
  const mod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!mod || event.altKey || event.shiftKey) return undefined;
  const key = event.key.toUpperCase();
  if (key === PALETTE_KEY) return { kind: 'palette' };
  const digit = /^Digit([0-9])$/.exec(event.code)?.[1];
  const item = NAV_ITEMS.find((nav) => nav.shortcut === (digit ?? key));
  return item ? { kind: 'go', to: item.to } : undefined;
}

/** The keys to show for a shortcut: ["Ctrl", "K"], or ["⌘", "K"] on macOS. */
export function shortcutKeys(key: string, isMac = IS_MAC): string[] {
  return [isMac ? '⌘' : 'Ctrl', key];
}
