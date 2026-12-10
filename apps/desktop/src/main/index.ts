// Main process entry: the secure shell (spec §3). Security settings live in
// web-preferences.ts, app-protocol.ts, harden.ts, fuses.ts and sandbox-guard.ts, each covered by
// security-baseline.test.ts. The dev server's CSP is set in electron.vite.config.ts.
// IPC: ipc/router.ts (procedures) and ipc/handler.ts (sender check, logging).
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { app, BrowserWindow, dialog, protocol, session, shell } from 'electron';

import {
  APP_ENTRY_URL,
  APP_SCHEME,
  PRIVILEGED_SCHEMES,
  appOriginFor,
  appResponse,
  devServerUrlFor,
  isSameOrigin,
} from './app-protocol';
import { hardenSession, hardenWebContents } from './harden';
import { startIpcHandler } from './ipc/handler';
import { sandboxRefusal } from './sandbox-guard';
import { showWhenReady } from './show-window';
import { webPreferences } from './web-preferences';

const devServerUrl = devServerUrlFor({ isPackaged: app.isPackaged, env: process.env });
const rendererDir = join(import.meta.dirname, '../renderer');
const preloadPath = join(import.meta.dirname, '../preload/index.cjs');

const appOrigin = appOriginFor(devServerUrl);
const isAppUrl = (url: string) => isSameOrigin(appOrigin, url);

let mainWindow: BrowserWindow | null = null;

function log(line: string): void {
  console.error(`career-aid: ${line}`);
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    title: 'career-aid',
    width: 1280,
    height: 800,
    // Half a 14" laptop screen (IA §2); the sidebar collapses to icons below 900 px.
    minWidth: 768,
    minHeight: 600,
    show: false,
    webPreferences: webPreferences(preloadPath),
  });
  showWhenReady(mainWindow, log);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.loadURL(devServerUrl ?? APP_ENTRY_URL).catch((error: unknown) => {
    // Never leave a hidden window holding the single-instance lock.
    console.error('career-aid: the window failed to load', error);
    mainWindow?.show();
  });
}

// Must run before `ready`.
protocol.registerSchemesAsPrivileged(PRIVILEGED_SCHEMES);

const refusal = sandboxRefusal({
  hasSwitch: (name) => app.commandLine.hasSwitch(name),
  env: process.env,
  preferredLanguages: app.getPreferredSystemLanguages(),
});
if (refusal) {
  // No window, no lock, no IPC: just the message. Before `ready` Linux prints the box to stderr
  // only, and with no display at all (headless) it can't open one.
  console.error(`${refusal.title}\n${refusal.message}`);
  void app.whenReady().then(() => {
    if (app.commandLine.getSwitchValue('ozone-platform') !== 'headless') {
      dialog.showErrorBox(refusal.title, refusal.message);
    }
    app.exit(1);
  });
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  // Every session, including ones later steps create (the capture window's), denies permissions.
  app.on('session-created', hardenSession);

  app.on('web-contents-created', (_event, contents) => {
    hardenWebContents(contents, {
      isAppUrl,
      openExternal: (url) => void shell.openExternal(url),
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  void app.whenReady().then(() => {
    // Also hardened directly, so the baseline doesn't depend on when the default session is created.
    hardenSession(session.defaultSession);
    protocol.handle(APP_SCHEME, (request) => appResponse(rendererDir, request.url, readFile));
    startIpcHandler({
      isAppUrl,
      isDev: !app.isPackaged,
      appInfo: { version: app.getVersion(), platform: process.platform },
      log,
    });
    createWindow();
  });
}
