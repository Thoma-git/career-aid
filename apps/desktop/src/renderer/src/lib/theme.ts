// Light, dark or system (M0.8a, decision 0022). The choice lives in localStorage until Settings →
// Appearance stores it with the workspace (M1); public/theme-init.js applies it before first paint.
import { warnChoiceNotSaved } from './save-warning';

export const THEME_KEY = 'career-aid.theme';

export const THEME_CHOICES = ['light', 'dark', 'system'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

const SYSTEM_DARK = '(prefers-color-scheme: dark)';

export function parseThemeChoice(stored: string | null): ThemeChoice {
  return THEME_CHOICES.find((choice) => choice === stored) ?? 'system';
}

export function isDark(choice: ThemeChoice, systemDark: boolean): boolean {
  return choice === 'dark' || (choice === 'system' && systemDark);
}

function readThemeChoice(): ThemeChoice {
  try {
    return parseThemeChoice(localStorage.getItem(THEME_KEY));
  } catch {
    return 'system';
  }
}

/** Applies the choice; with "system", follows the OS until the returned stop is called. */
function applyThemeChoice(choice: ThemeChoice): () => void {
  const query = matchMedia(SYSTEM_DARK);
  const apply = () =>
    document.documentElement.classList.toggle('dark', isDark(choice, query.matches));
  apply();
  if (choice !== 'system') return () => undefined;
  query.addEventListener('change', apply);
  return () => {
    query.removeEventListener('change', apply);
  };
}

// One choice for the whole renderer: the Settings switch and the palette both set it.
let current: ThemeChoice | undefined;
let stopFollowing: () => void = () => undefined;
const listeners = new Set<() => void>();

export function getThemeChoice(): ThemeChoice {
  current ??= readThemeChoice();
  return current;
}

/** Called once at startup, so the app follows the OS from launch, whichever page is open. */
export function initTheme(): void {
  stopFollowing = applyThemeChoice(getThemeChoice());
}

/** Keeps and applies a new choice. */
export function setThemeChoice(choice: ThemeChoice): void {
  if (choice === current) return;
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {
    // Storage unavailable: the choice lasts for this session only.
    warnChoiceNotSaved();
  }
  stopFollowing();
  stopFollowing = applyThemeChoice(choice);
  current = choice;
  for (const listener of listeners) listener();
}

export function subscribeThemeChoice(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
