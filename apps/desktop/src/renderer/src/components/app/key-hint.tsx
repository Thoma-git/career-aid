import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { isMacPlatform, shortcutKeys } from '@/lib/shortcuts';

/** A shortcut as keys, "Ctrl K" (or "⌘ K" on macOS). Never in the sidebar itself (IA §7). */
export function KeyHint({ shortcut }: { shortcut: string }) {
  return (
    <KbdGroup>
      {shortcutKeys(shortcut, isMacPlatform()).map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </KbdGroup>
  );
}
