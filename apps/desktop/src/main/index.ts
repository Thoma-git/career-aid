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
import { errorTag } from './error-tag';
import { hardenSession, hardenWebContents } from './harden';
import { startIpcHandler } from './ipc/handler';
import { sandboxRefusal } from './sandbox-guard';
import { showWhenReady } from './show-window';
import { startupFailure } from './startup-failure';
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

/** Shows the message (no box when headless: there is no display) and quits with exit code 1. */
function explainAndQuit({ title, message }: { title: string; message: string }): void {
  if (app.commandLine.getSwitchValue('ozone-platform') !== 'headless') {
    dialog.showErrorBox(title, message);
  }
  app.exit(1);
}

/** Explains and quits, so no process lingers without a window holding the single-instance lock. */
function failStartup(error: unknown): void {
  const failure = startupFailure(error, app.getPreferredSystemLanguages());
  log(failure.logLine);
  // The full error only in development: packaged logs keep to classes and codes.
  if (!app.isPackaged) console.error(error);
  explainAndQuit(failure);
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
  // Codes and reasons only: the URL is the app's own page.
  mainWindow.webContents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
    log(`page load failed: ${String(code)} ${description}${isMainFrame ? '' : ' (sub-frame)'}`);
  });
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    log(`renderer gone: ${details.reason}, exit code ${String(details.exitCode)}`);
  });
  // The app's own page didn't load: an empty window would explain nothing. ERR_ABORTED only
  // means a newer navigation took over, such as the dev server reloading the page.
  mainWindow.loadURL(devServerUrl ?? APP_ENTRY_URL).catch((error: unknown) => {
    if ((error as { code?: unknown }).code === 'ERR_ABORTED') return;
    failStartup(error);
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
    explainAndQuit(refusal);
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
      openExternal: (url) => {
        shell.openExternal(url).catch((error: unknown) => {
          log(`opening a link failed: ${errorTag(error)}`);
        });
      },
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  void app
    .whenReady()
    .then(() => {
      // Also hardened directly, so the baseline doesn't depend on when the default session is created.
      hardenSession(session.defaultSession);
      protocol.handle(APP_SCHEME, (request) =>
        appResponse(rendererDir, request.url, readFile, log),
      );
      startIpcHandler({
        isAppUrl,
        isDev: !app.isPackaged,
        appInfo: { version: app.getVersion(), platform: process.platform },
        log,
      });
      createWindow();
    })
    .catch(failStartup);
}
