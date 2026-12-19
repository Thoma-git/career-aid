import { Button } from '@/components/ui/button';

/** The one action of a notice or banner. */
export interface NoticeAction {
  label: string;
  run: () => void;
  /** Shown disabled but kept focusable, so a keyboard user stays on it while it works. */
  busy: boolean;
}

export function ActionButton({ action }: { action: NoticeAction }) {
  return (
    <Button
      size="sm"
      variant="outline"
      focusableWhenDisabled
      disabled={action.busy}
      onClick={action.run}
    >
      {action.label}
    </Button>
  );
}
