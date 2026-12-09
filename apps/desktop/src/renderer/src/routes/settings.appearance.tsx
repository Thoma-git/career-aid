import { createFileRoute } from '@tanstack/react-router';

import { ThemeSwitch } from '@/components/app/theme-switch';

// English until M0.9 moves every string into i18next.
export const Route = createFileRoute('/settings/appearance')({ component: Appearance });

function Appearance() {
  return (
    <section aria-labelledby="settings-theme" className="flex flex-col gap-3">
      <h2 id="settings-theme" className="text-section-title">
        Theme
      </h2>
      <p className="text-muted-foreground">System follows your computer's light or dark setting.</p>
      <ThemeSwitch />
    </section>
  );
}
