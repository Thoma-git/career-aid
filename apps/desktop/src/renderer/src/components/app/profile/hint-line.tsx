import { InfoIcon } from 'lucide-react';

/** A completeness hint (spec §6, decision 0047): one quiet line that blocks nothing. */
export function HintLine({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-caption text-foreground-secondary">
      <InfoIcon aria-hidden className="mt-0.5 size-3.5 flex-none" />
      <span>{children}</span>
    </p>
  );
}
