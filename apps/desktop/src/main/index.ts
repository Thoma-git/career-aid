// Main process entry: the secure shell (spec §3). Security settings live in
// web-preferences.ts, app-protocol.ts, harden.ts, fuses.ts and sandbox-guard.ts, each covered by
// security-baseline.test.ts. The dev server's CSP is set in electron.vite.config.ts.
// IPC: ipc/router.ts (procedures) and ipc/handler.ts (sender check, logging).
import { readFile } from 'node:fs/promises';
import { tmpdir, userInfo } from 'node:os';
import { join, resolve } from 'node:path';

import { type WorkspaceSession, createWorkspaceSession, loadAppConfig } from '@career-aid/core';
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
import { appDirsFor } from './platform/app-dirs';
import { createDemoCopy, discardDemoCopy } from './platform/demo-copy';
import { createNodePlatform } from './platform/node-platform';
import { folderToShow, revealPathFor } from './platform/reveal';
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
let workspace: WorkspaceSession | null = null;

/** How long quitting waits for the open folder to close (history saved, lock released). */
const CLOSE_TIMEOUT_MS = 5_000;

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

/** The computer's user name, for a new folder's profile name; empty if the OS won't say. */
function userName(): string {
  try {
    return userInfo().username;
  } catch {
    return '';
  }
}

/** The workspace session (decision 0041): the app's one open data folder. */
async function startWorkspace(): Promise<WorkspaceSession> {
  const platform = createNodePlatform({
    appDirs: appDirsFor({
      isPackaged: app.isPackaged,
      appPath: app.getAppPath(),
      execPath: process.execPath,
      resourcesPath: process.resourcesPath,
      platform: process.platform,
    }),
    appConfigDir: app.getPath('userData'),
  });
  const config = await loadAppConfig(platform);
  if (config.issue) log(`app config: ${config.issue.kind}`);
  // Packaged: an extra resource (electron-builder.config.ts); in development: the repository's.
  const example = app.isPackaged
    ? join(process.resourcesPath, 'examples', 'jane-doe')
    : resolve(app.getAppPath(), '../../examples/jane-doe');
  const temp = tmpdir();
  const session = createWorkspaceSession({
    platform,
    config,
    appVersion: app.getVersion(),
    userName: userName(),
    // The renderer never sends a path: the dialog runs here (decision 0041).
    pickFolder: async () => {
      const options: Electron.OpenDialogOptions = {
        properties: ['openDirectory', 'createDirectory'],
      };
      const picked = await (mainWindow
        ? dialog.showOpenDialog(mainWindow, options)
        : dialog.showOpenDialog(options));
      return picked.canceled ? null : (picked.filePaths[0] ?? null);
    },
    demo: {
      create: () => createDemoCopy(example, temp),
      discard: (root) => discardDemoCopy(root, temp),
    },
    log,
    // Only inside the open folder, and "open" only for data files' text formats (decision 0043).
    reveal: async (root, path, how) => {
      const target = await revealPathFor(root, path, how);
      if (target === null) return false;
      if (how === 'show') {
        shell.showItemInFolder(target);
        return true;
      }
      return (await shell.openPath(target)) === '';
    },
    // A known folder, checked by the session, shown in its parent: opening it could start a
    // program (a macOS app bundle is a folder too).
    showFolder: async (root) => {
      const target = await folderToShow(root);
      if (target === null) return false;
      shell.showItemInFolder(target);
      return true;
    },
  });
  // Not awaited: the window opens meanwhile, and `workspace.state` waits for it.
  session.start().catch((error: unknown) => {
    log(`reopening the last folder failed: ${errorTag(error)}`);
  });
  return session;
}

/** Close the open folder before quitting: history saved, lock released, demo copy removed. */
function closeWorkspaceOnQuit(): void {
  let closed = false;
  app.on('before-quit', (event) => {
    if (closed || !workspace) return;
    event.preventDefault();
    const timeout = new Promise<void>((done) => setTimeout(done, CLOSE_TIMEOUT_MS));
    void Promise.race([workspace.close(), timeout])
      .catch((error: unknown) => {
        log(`closing the data folder failed: ${errorTag(error)}`);
      })
      .finally(() => {
        closed = true;
        app.quit();
      });
  });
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

  closeWorkspaceOnQuit();

  void app
    .whenReady()
    .then(async () => {
      // Also hardened directly, so the baseline doesn't depend on when the default session is created.
      hardenSession(session.defaultSession);
      protocol.handle(APP_SCHEME, (request) =>
        appResponse(rendererDir, request.url, readFile, log),
      );
      workspace = await startWorkspace();
      startIpcHandler({
        isAppUrl,
        isDev: !app.isPackaged,
        appInfo: { version: app.getVersion(), platform: process.platform },
        log,
        workspace,
      });
      createWindow();
    })
    .catch(failStartup);
}
