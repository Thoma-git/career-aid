// Spike S4 (M0.15): tray, close to tray, autostart minimised, notifications and the opt-in update
// notice, in a tiny Electron app packaged like the real one (AppImage, deb, rpm). Throwaway.
//   pnpm start [--label=<name>] [--hidden]
// Every event is appended to <userData>/results-<label>.jsonl and shown in the window.
import { execFile } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { hostname, homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { app, BrowserWindow, ipcMain, Menu, net, Notification, Tray } from 'electron';

const here = dirname(fileURLToPath(import.meta.url));
const run = promisify(execFile);
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const label = arg('label') ?? `${hostname()}-${process.env.XDG_CURRENT_DESKTOP ?? 'unknown'}`.replace(/[^\w.-]/g, '_');
const startHidden = process.argv.includes('--hidden');
const APP_NAME = 'career-aid-spike-s4';
const REPOS = ['Thoma-git/career-aid', 'electron/electron'];

let win = null;
let tray = null;
let closeToTray = true;
let trayHost = null; // last answer of the StatusNotifierWatcher check
let quitting = false;
const logLines = [];
let logFile = null;

function log(event, data = {}) {
  const line = { t: new Date().toISOString(), event, ...data };
  logLines.push(line);
  if (logFile) appendFileSync(logFile, `${JSON.stringify(line)}\n`);
  win?.webContents.send('s4:log', line);
  console.log(JSON.stringify(line));
}

// --- tray host -------------------------------------------------------------------------------
// Electron's Linux tray is a StatusNotifierItem. It shows only where a StatusNotifierWatcher runs
// and a host has registered with it (KDE Plasma; GNOME only with an AppIndicator extension).
async function busctl(...args) {
  try {
    const { stdout } = await run('busctl', ['--user', ...args], { timeout: 3000 });
    return stdout.trim();
  } catch (error) {
    return `error: ${String(error.stderr || error.message).trim().split('\n')[0]}`;
  }
}

async function checkTrayHost() {
  const owner = await busctl('call', 'org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'NameHasOwner', 's', 'org.kde.StatusNotifierWatcher');
  const host = owner === 'b true'
    ? await busctl('get-property', 'org.kde.StatusNotifierWatcher', '/StatusNotifierWatcher', 'org.kde.StatusNotifierWatcher', 'IsStatusNotifierHostRegistered')
    : 'no watcher';
  return { watcher: owner, hostRegistered: host, available: owner === 'b true' && host === 'b true' };
}

async function pollTrayHost() {
  const result = await checkTrayHost();
  if (trayHost?.available !== result.available || trayHost === null) log('tray-host', result);
  trayHost = result;
}

// --- window ----------------------------------------------------------------------------------
function createWindow() {
  win = new BrowserWindow({
    width: 760,
    height: 640,
    show: false,
    title: APP_NAME,
    webPreferences: { preload: join(here, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.loadFile(join(here, 'index.html'));
  win.webContents.once('did-finish-load', () => {
    for (const line of logLines) win.webContents.send('s4:log', line);
    win.webContents.send('s4:state', state());
  });
  win.on('close', (event) => {
    if (quitting) return;
    if (closeToTray && trayHost?.available) {
      event.preventDefault();
      win.hide();
      log('close', { action: 'hidden to tray' });
    } else if (closeToTray) {
      event.preventDefault();
      win.minimize();
      log('close', { action: 'minimised (no tray host)' });
    } else {
      log('close', { action: 'quit' });
    }
  });
  win.on('minimize', () => log('window', { state: 'minimised' }));
  win.on('show', () => log('window', { state: 'shown' }));
  if (!startHidden) win.once('ready-to-show', () => win.show());
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createTray() {
  const icon = app.isPackaged ? join(process.resourcesPath, 'tray.png') : join(here, '../../apps/desktop/build/icons/32x32.png');
  tray = new Tray(icon);
  tray.setToolTip(APP_NAME);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Show window', click: () => { log('tray-menu', { item: 'show' }); showWindow(); } },
      { label: 'Send notification', click: () => { log('tray-menu', { item: 'notify' }); notify(); } },
      { type: 'separator' },
      { label: 'Quit', click: () => { log('tray-menu', { item: 'quit' }); quitting = true; app.quit(); } },
    ]),
  );
  tray.on('click', () => { log('tray-click'); showWindow(); });
  log('tray-created', { icon });
}

// --- notifications ---------------------------------------------------------------------------
function notify() {
  const supported = Notification.isSupported();
  if (!supported) return log('notification', { supported });
  const n = new Notification({ title: 'career-aid', body: '3 new recommendations (spike S4)' });
  n.on('show', () => log('notification', { supported, state: 'show' }));
  n.on('click', () => { log('notification', { state: 'click' }); showWindow(); });
  n.on('close', () => log('notification', { state: 'close' }));
  n.on('failed', (_e, error) => log('notification', { state: 'failed', error }));
  n.show();
}

// --- autostart -------------------------------------------------------------------------------
// XDG autostart (spec §3). In an AppImage, process.execPath is inside the temporary mount, which
// is gone after exit: the launcher must point at $APPIMAGE.
function autostartFile() {
  const config = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  return join(config, 'autostart', `${APP_NAME}.desktop`);
}

function launchCommand() {
  if (process.env.APPIMAGE) return { exec: process.env.APPIMAGE, args: [], kind: 'appimage' };
  if (app.isPackaged) return { exec: process.execPath, args: [], kind: 'installed' };
  return { exec: process.execPath, args: [here], kind: 'dev' };
}

function setAutostart(on) {
  const file = autostartFile();
  if (!on) {
    rmSync(file, { force: true });
    return log('autostart', { on, file });
  }
  const { exec, args, kind } = launchCommand();
  const quote = (s) => `"${s.replace(/(["`$\\])/g, '\\$1')}"`;
  const content = [
    '[Desktop Entry]',
    'Type=Application',
    `Name=${APP_NAME}`,
    `Exec=${[exec, ...args].map(quote).join(' ')} --hidden --label=${label}-autostart`,
    'Icon=career-aid-spike-s4',
    'X-GNOME-Autostart-enabled=true',
    'NoDisplay=true',
    '',
  ].join('\n');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  log('autostart', { on, file, kind, exec });
}

// --- update notice ---------------------------------------------------------------------------
// Opt-in, off by default (spec §16, decision 0004): the latest normal GitHub Release, linked.
function newer(tag, current) {
  const parse = (v) => v.replace(/^v/, '').split('-')[0].split('.').map(Number);
  const [a, b] = [parse(tag), parse(current)];
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return false;
}

async function checkUpdate(url, timeoutMs = 10_000) {
  const started = performance.now();
  try {
    const res = await net.fetch(url, {
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': APP_NAME },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const ms = Math.round(performance.now() - started);
    const remaining = res.headers.get('x-ratelimit-remaining');
    if (res.status === 404) return log('update', { url, status: 404, result: 'no release published', ms, remaining });
    if (!res.ok) return log('update', { url, status: res.status, result: 'error', ms, remaining });
    const body = await res.json();
    log('update', {
      url, status: res.status, ms, remaining,
      tag: body.tag_name, prerelease: body.prerelease, link: body.html_url,
      current: app.getVersion(), newer: newer(body.tag_name, app.getVersion()),
    });
  } catch (error) {
    log('update', { url, result: 'failed', ms: Math.round(performance.now() - started), error: `${error.name}: ${error.message}` });
  }
}

async function checkUpdates() {
  for (const repo of REPOS) await checkUpdate(`https://api.github.com/repos/${repo}/releases/latest`);
  await checkUpdate('http://127.0.0.1:59999/', 5000); // nothing listens: connection refused
  await checkUpdate('http://10.255.255.1/', 3000); // unroutable: timeout
}

// --- wiring ----------------------------------------------------------------------------------
function state() {
  return { label, closeToTray, autostart: existsSync(autostartFile()), trayHost, logFile };
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => { log('second-instance', { argv: argv.slice(1) }); showWindow(); });
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => app.quit());

  app.whenReady().then(async () => {
    mkdirSync(app.getPath('userData'), { recursive: true });
    logFile = join(app.getPath('userData'), `results-${label}.jsonl`);
    log('start', {
      label, hidden: startHidden, version: app.getVersion(), electron: process.versions.electron,
      packaged: app.isPackaged, launch: launchCommand().kind, execPath: process.execPath, appimage: process.env.APPIMAGE ?? null,
      noSandboxSwitch: app.commandLine.hasSwitch('no-sandbox'), argv: process.argv.slice(1),
      desktop: process.env.XDG_CURRENT_DESKTOP, session: process.env.XDG_SESSION_TYPE,
      autostartId: process.env.DESKTOP_AUTOSTART_ID ?? null, logFile,
    });
    await pollTrayHost();
    setInterval(pollTrayHost, 5000);
    createTray();
    createWindow();
    if (startHidden) log('window', { state: 'started hidden' });
    for (const action of (arg('auto') ?? '').split(',').filter(Boolean)) await act(action, true);
  });

  ipcMain.handle('s4:action', (_e, action, value) => act(action, value));
}

// Also callable from the command line: --auto=update,quit runs those actions after start.
async function act(action, value) {
    switch (action) {
      case 'notify': notify(); break;
      case 'close-to-tray': closeToTray = Boolean(value); log('setting', { closeToTray }); break;
      case 'autostart': setAutostart(Boolean(value)); break;
      case 'update': await checkUpdates(); break;
      case 'tray-host': trayHost = null; await pollTrayHost(); break;
      case 'quit': quitting = true; app.quit(); break;
      default: log('unknown-action', { action });
    }
    return state();
}
