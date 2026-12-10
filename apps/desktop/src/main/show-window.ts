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
  const fallback = setTimeout(() => {
    if (window.isDestroyed() || window.isVisible()) return;
    log(`window shown after ${String(SHOW_FALLBACK_MS)} ms without ready-to-show`);
    window.show();
  }, SHOW_FALLBACK_MS);

  window.once('ready-to-show', () => {
    clearTimeout(fallback);
    if (!window.isDestroyed() && !window.isVisible()) window.show();
  });
}
