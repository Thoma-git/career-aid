import type { LucideIcon } from 'lucide-react';

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { cn } from 'cn';

/**
 * What a screen or card shows while it has nothing yet (components.md `EmptyState`): an icon, a
 * title, one sentence on what will appear, and at most one next step. No illustration, no apology.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  variant = 'page',
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  variant?: 'page' | 'card';
}) {
  return (
    <Empty className={cn(variant === 'card' && 'items-start p-0 text-left')}>
      <EmptyHeader className={cn(variant === 'card' && 'items-start')}>
        <EmptyMedia>
          <Icon aria-hidden className="size-5 text-muted-foreground" />
        </EmptyMedia>
        <EmptyTitle className="text-card-title">{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}
