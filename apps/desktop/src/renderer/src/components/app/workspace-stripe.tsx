// The workspace accent stripe (components.md `WorkspaceStripe`, spec §15): a short vertical bar in
// the workspace's colour beside its name. Decorative; the name beside it is what is read out.
import type { WorkspaceAccent } from '@career-aid/core';

import { ACCENT_FILL } from '@/lib/workspace';
import { cn } from 'cn';

/** `className` sets the height. */
export function WorkspaceStripe({
  accent,
  className,
}: {
  accent: WorkspaceAccent;
  className: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'w-(--stroke-stripe-width) flex-none rounded-xs',
        ACCENT_FILL[accent],
        className,
      )}
    />
  );
}
