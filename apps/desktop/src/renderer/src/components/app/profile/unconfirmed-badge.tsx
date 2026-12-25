import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';

/** Marks an item the person hasn't confirmed: AI writing never uses it (spec §6). */
export function UnconfirmedBadge() {
  const { t } = useTranslation();
  return (
    <Badge variant="outline" className="border-dashed border-input">
      {t('profile.unconfirmed.badge')}
    </Badge>
  );
}
