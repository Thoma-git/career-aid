import { type LucideIcon, MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  getThemeChoice,
  setThemeChoice,
  subscribeThemeChoice,
  THEME_CHOICES,
  type ThemeChoice,
} from '@/lib/theme';
import type { Label } from '@/lib/nav';

/** The look of the chosen option in a settings switch: shadcn's muted "on" fill barely differs from the light page. */
export const PRESSED_CLASS = 'aria-pressed:border-primary aria-pressed:bg-primary/10';

export const THEME_OPTIONS: Record<ThemeChoice, { label: Label; Icon: LucideIcon }> = {
  light: { label: (t) => t('theme.light'), Icon: SunIcon },
  dark: { label: (t) => t('theme.dark'), Icon: MoonIcon },
  system: { label: (t) => t('theme.system'), Icon: MonitorIcon },
};

/** Light, dark or system; the choice is kept and applied at once. */
export function ThemeSwitch() {
  const { t } = useTranslation();
  const choice = useSyncExternalStore(subscribeThemeChoice, getThemeChoice);

  return (
    <ToggleGroup
      aria-label={t('theme.title')}
      variant="outline"
      value={[choice]}
      onValueChange={(values: unknown[]) => {
        const next = THEME_CHOICES.find((option) => values.includes(option));
        if (next) setThemeChoice(next);
      }}
    >
      {THEME_CHOICES.map((option) => {
        const { label, Icon } = THEME_OPTIONS[option];
        return (
          <ToggleGroupItem key={option} value={option} className={PRESSED_CLASS}>
            <Icon aria-hidden />
            {label(t)}
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}
