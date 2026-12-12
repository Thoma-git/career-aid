import { Toast } from '@base-ui/react/toast';
import type { TFunction } from 'i18next';
import { TriangleAlertIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { type ToastMessage, toastManager } from '@/lib/toasts';

const MESSAGES: Record<ToastMessage, (t: TFunction) => { title: string; description: string }> = {
  choiceNotSaved: (t) => ({
    title: t('saveWarning.title'),
    description: t('saveWarning.description'),
  }),
};

/** Toasts from `toastManager`, stacked bottom right above the page (components.md: Toast). */
export function AppToasts() {
  return (
    <Toast.Provider toastManager={toastManager}>
      <Toast.Portal>
        <Toast.Viewport className="fixed right-4 bottom-4 z-50 flex w-80 flex-col gap-2 outline-none">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

function ToastList() {
  const { t } = useTranslation();
  const { toasts } = Toast.useToastManager<{ message: ToastMessage }>();
  return toasts.map((toast) => {
    const text = toast.data ? MESSAGES[toast.data.message](t) : undefined;
    return (
      <Toast.Root
        key={toast.id}
        toast={toast}
        className="flex gap-3 rounded-xl bg-popover p-4 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none focus-visible:ring-2 focus-visible:ring-ring data-ending-style:animate-out data-ending-style:fade-out-0 data-starting-style:animate-in data-starting-style:fade-in-0"
      >
        {toast.type === 'warning' && (
          <TriangleAlertIcon
            aria-hidden
            className="mt-0.5 size-4 flex-none text-feedback-warning-fg"
          />
        )}
        <Toast.Content className="flex min-w-0 flex-1 flex-col gap-1">
          <Toast.Title className="font-medium">{text?.title}</Toast.Title>
          <Toast.Description className="text-muted-foreground">
            {text?.description}
          </Toast.Description>
        </Toast.Content>
        <Toast.Close
          aria-label={t('toast.close')}
          render={<Button variant="ghost" size="icon-sm" className="-mt-1 -mr-2 flex-none" />}
        >
          <XIcon />
        </Toast.Close>
      </Toast.Root>
    );
  });
}
