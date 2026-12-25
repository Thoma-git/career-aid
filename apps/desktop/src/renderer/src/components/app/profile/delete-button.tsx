// Delete in the profile editor asks first (owner's choice, decision 0046): it can't be undone, and
// skills may lose the entry as evidence, which the dialog says.
import { Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

export function DeleteButton({
  name,
  skills,
  compact = false,
  onDelete,
}: {
  /** The entry's title or text, as the person knows it. */
  name: string;
  /** How many skills name it as evidence. */
  skills: number;
  /** An icon in a list row instead of a labelled button. */
  compact?: boolean;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      {compact ? (
        <AlertDialogTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('profile.delete.named', { name })}
            />
          }
        >
          <Trash2Icon aria-hidden />
        </AlertDialogTrigger>
      ) : (
        <AlertDialogTrigger render={<Button variant="outline" size="sm" />}>
          {t('profile.delete.open')}
        </AlertDialogTrigger>
      )}
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('profile.delete.title', { name })}</AlertDialogTitle>
          <AlertDialogDescription>
            {skills > 0
              ? t('profile.delete.withSkills', { count: skills })
              : t('profile.delete.description')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('profile.delete.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              // Closed at once: if the delete fails, the page behind says so.
              setOpen(false);
              onDelete();
            }}
          >
            {t('profile.delete.confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
