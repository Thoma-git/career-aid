// One toast manager for the renderer, so code outside React (theme.ts, language.ts) can show a
// toast. AppToasts renders them (Base UI Toast: no runtime <style> tag, so the CSP holds) and
// translates each message as it renders, so a toast follows a language switch.
import { Toast } from '@base-ui/react/toast';

export type ToastMessage = 'choiceNotSaved';

export const toastManager = Toast.createToastManager<{ message: ToastMessage }>();
