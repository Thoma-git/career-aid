import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { type Label, navItem, type NavPath } from '@/lib/nav';

/**
 * A sidebar page before its milestone: the nav item's title and icon, and its empty state from
 * IA §4 (without actions that don't work yet, decision 0023).
 */
export function PlaceholderPage({
  to,
  title,
  description,
  action,
}: {
  to: NavPath;
  title: Label;
  description: Label;
  action?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const item = navItem(to);
  return (
    <>
      <PageHeader title={item.label(t)} />
      <EmptyState icon={item.icon} title={title(t)} description={description(t)} action={action} />
    </>
  );
}
