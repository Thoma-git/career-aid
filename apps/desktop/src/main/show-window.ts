// The window opens hidden and is shown at `ready-to-show`, so it never flashes blank. Some
// systems never paint a hidden window (S4: Fedora KDE VM, software rendering), so that event
// never comes; the window is then shown after SHOW_FALLBACK_MS anyway, and the log says so.

export const SHOW_FALLBACK_MS = 3000;

interface ShowableWindow {
  once(event: 'ready-to-show', listener: () => void): unknown;
  show(): void;
  isVisible(): boolean;
  isDestroyed(): boolean;
}

export function showWhenReady(window: ShowableWindow, log: (line: string) => void): void {
  const showIfHidden = (): boolean => {
    if (window.isDestroyed() || window.isVisible()) return false;
    window.show();
    return true;
  };

  const fallback = setTimeout(() => {
    if (showIfHidden())
      log(`window shown after ${String(SHOW_FALLBACK_MS)} ms without ready-to-show`);
  }, SHOW_FALLBACK_MS);

  window.once('ready-to-show', () => {
    clearTimeout(fallback);
    showIfHidden();
  });
}
