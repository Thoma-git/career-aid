// Session and web-contents handlers of the Electron security baseline (spec §3, MUST).
import type { Session, WebContents } from 'electron';

export interface HardenOptions {
  /** True for the app's own pages (app:// in release, the dev server when unpackaged). */
  isAppUrl: (url: string) => boolean;
  /** Hands a vetted https: or mailto: link to the system browser or mail app. */
  openExternal: (url: string) => void;
}

/** Deny every permission. Features that need one go through IPC to the main process instead. */
export function hardenSession(session: Session): void {
  session.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false);
  });
  session.setPermissionCheckHandler(() => false);
  session.setDevicePermissionHandler(() => false);
  session.setDisplayMediaRequestHandler((_request, callback) => {
    callback(null);
  });
}

/** Keep every page on the app: no navigation away, no new windows, no webviews. */
export function hardenWebContents(contents: WebContents, options: HardenOptions): void {
  const stayInApp = (event: { url: string; preventDefault: () => void }) => {
    if (!options.isAppUrl(event.url)) event.preventDefault();
  };
  contents.on('will-navigate', stayInApp);
  contents.on('will-redirect', stayInApp);
  contents.on('will-frame-navigate', stayInApp);

  contents.setWindowOpenHandler(({ url }) => {
    if (isExternalLink(url)) options.openExternal(url);
    return { action: 'deny' };
  });

  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
}

function isExternalLink(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'mailto:';
  } catch {
    return false;
  }
}
