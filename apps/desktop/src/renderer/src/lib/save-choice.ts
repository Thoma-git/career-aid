// Theme and language choices live in localStorage until app settings exist (M1). When storage
// refuses a write, the choice still applies for this run; say so once, not on every switch.
import { toastManager } from './toasts';

let warned = false;

/** Keeps a choice for the next start, or warns (once per run) that it can't. */
export function saveChoice(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    if (warned) return;
    warned = true;
    toastManager.add({
      type: 'warning',
      data: { message: 'choiceNotSaved' },
      // Stays until dismissed: it explains why the next start looks different.
      timeout: 0,
    });
  }
}
