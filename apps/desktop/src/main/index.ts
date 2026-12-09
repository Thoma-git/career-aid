// Main process entry: the secure shell (spec §3). Security settings live in
// web-preferences.ts, app-protocol.ts, harden.ts and fuses.ts, each covered by
// security-baseline.test.ts.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { app, BrowserWindow, protocol, session, shell } from 'electron';

import {
  APP_ENTRY_URL,
  APP_ORIGIN,
  APP_SCHEME,
  DEV_CSP,
  PRIVILEGED_SCHEMES,
  appResponse,
} from './app-protocol';
import { hardenSession, hardenWebContents } from './harden';
import { webPreferences } from './web-preferences';

/** The Vite dev server, only when running unpackaged under `electron-vite dev`. */
const devServerUrl = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
const rendererDir = join(import.meta.dirname, '../renderer');
const preloadPath = join(import.meta.dirname, '../preload/index.cjs');

function originOf(url: string): string | null {
  try {
    const { protocol: scheme, host } = new URL(url);
    return `${scheme}//${host}`;
  } catch {
    return null;
  }
}

const appOrigin = devServerUrl ? originOf(devServerUrl) : APP_ORIGIN;
const isAppUrl = (url: string) => appOrigin !== null && originOf(url) === appOrigin;

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    title: 'career-aid',
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    show: false,
    webPreferences: webPreferences(preloadPath),
  });
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  void mainWindow.loadURL(devServerUrl ?? APP_ENTRY_URL);
}

// Must run before `ready`.
protocol.registerSchemesAsPrivileged(PRIVILEGED_SCHEMES);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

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
    hardenSession(session.defaultSession);
    protocol.handle(APP_SCHEME, (request) => appResponse(rendererDir, request.url, readFile));
    if (devServerUrl) {
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({
          responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [DEV_CSP] },
        });
      });
    }
    createWindow();
  });
}
