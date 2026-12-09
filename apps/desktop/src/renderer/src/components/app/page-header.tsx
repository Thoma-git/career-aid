import { SearchIcon } from 'lucide-react';

import { PALETTE_KEY } from '@/lib/shortcuts';

import { useOpenPalette } from './command-palette';
import { KeyHint } from './key-hint';

/** Page title, the field that opens the palette, and at most one primary action (IA §5). */
export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  const openPalette = useOpenPalette();
  return (
    <header className="flex flex-wrap items-center gap-4">
      <div className="flex-1">
        <h1 className="text-page-title">{title}</h1>
        {subtitle && <p className="mt-0.5 text-muted-foreground">{subtitle}</p>}
      </div>
      <button
        type="button"
        onClick={openPalette}
        className="flex min-w-[260px] items-center gap-2 rounded-lg border border-border bg-card py-2 pr-2.5 pl-3 text-muted-foreground outline-none hover:border-ring/60 focus-visible:ring-3 focus-visible:ring-ring/50 max-[900px]:min-w-0"
      >
        <SearchIcon aria-hidden className="size-4" />
        <span className="flex-1 text-left max-[900px]:sr-only">Search or run a command</span>
        <KeyHint shortcut={PALETTE_KEY} />
      </button>
      {action}
    </header>
  );
}
