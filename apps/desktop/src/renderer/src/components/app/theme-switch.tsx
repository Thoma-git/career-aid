import { type LucideIcon, MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { applyThemeChoice, readThemeChoice, THEME_CHOICES, type ThemeChoice } from '@/lib/theme';

// English until M0.9 moves every string into i18next.
const OPTIONS: Record<ThemeChoice, { label: string; Icon: LucideIcon }> = {
  light: { label: 'Light', Icon: SunIcon },
  dark: { label: 'Dark', Icon: MoonIcon },
  system: { label: 'System', Icon: MonitorIcon },
};

/** Light, dark or system; the choice is kept and applied at once. */
export function ThemeSwitch() {
  const [choice, setChoice] = useState<ThemeChoice>(readThemeChoice);

  useEffect(() => applyThemeChoice(choice), [choice]);

  return (
    <ToggleGroup
      aria-label="Theme"
      variant="outline"
      value={[choice]}
      onValueChange={(values: unknown[]) => {
        const next = THEME_CHOICES.find((option) => values.includes(option));
        if (next) setChoice(next);
      }}
    >
      {THEME_CHOICES.map((option) => {
        const { label, Icon } = OPTIONS[option];
        return (
          <ToggleGroupItem
            key={option}
            value={option}
            // The muted fill shadcn uses for "on" barely differs from the light page background.
            className="aria-pressed:border-primary aria-pressed:bg-primary/10"
          >
            <Icon aria-hidden />
            {label}
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}
