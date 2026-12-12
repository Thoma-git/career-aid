// One toast manager for the renderer, so code outside React (theme.ts, language.ts) can show a
// toast. AppToasts renders them (Base UI Toast: no runtime <style> tag, so the CSP holds).
import { Toast } from '@base-ui/react/toast';

export const toastManager = Toast.createToastManager();
