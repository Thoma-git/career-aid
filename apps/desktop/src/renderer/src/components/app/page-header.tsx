import { SearchIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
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
  const { t } = useTranslation();
  const openPalette = useOpenPalette();
  return (
    <header className="flex flex-wrap items-center gap-4">
      <div className="flex-1">
        <h1 className="text-page-title">{title}</h1>
        {subtitle && <p className="mt-0.5 text-muted-foreground">{subtitle}</p>}
      </div>
      <Button
        variant="outline"
        onClick={openPalette}
        className="h-auto min-w-[260px] justify-start gap-2 bg-card py-2 pr-2.5 pl-3 font-normal text-muted-foreground collapsed:min-w-0"
      >
        <SearchIcon aria-hidden />
        <span className="flex-1 text-left collapsed:sr-only">{t('palette.placeholder')}</span>
        <KeyHint shortcut={PALETTE_KEY} />
      </Button>
      {action}
    </header>
  );
}
