// Spike S1 (M0.12) main process. Throwaway: it mirrors the app's renderer settings
// (apps/desktop/src/main/web-preferences.ts) and release CSP (app-protocol.ts) so the five
// libraries are tried under the same rules, then prints what the machine reports.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize, relative } from 'node:path';

import { app, BrowserWindow, protocol, screen, session } from 'electron';

const ROOT = join(import.meta.dirname, 'out');
const ORIGIN = 'app://s1';

// Copied from app-protocol.ts (RELEASE_CSP). Keep them equal: a library that needs more is a finding.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.pdf': 'application/pdf',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
};

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const log = (...args) => console.log('[s1]', ...args);

app.whenReady().then(async () => {
  protocol.handle('app', async (request) => {
    const headers = { 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff' };
    const url = new URL(request.url);
    const file = normalize(join(ROOT, decodeURIComponent(url.pathname) || '/index.html'));
    if (relative(ROOT, file).startsWith('..')) return new Response(null, { status: 404, headers });
    try {
      const body = await readFile(file);
      const type = TYPES[extname(file)] ?? 'application/octet-stream';
      return new Response(body, { headers: { ...headers, 'Content-Type': type } });
    } catch {
      log('404', url.pathname);
      return new Response(null, { status: 404, headers });
    }
  });

  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));

  const display = screen.getPrimaryDisplay();
  const gpu = await app.getGPUInfo('basic').catch(() => null);
  const info = {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    session: process.env.XDG_SESSION_TYPE ?? '?',
    desktop: process.env.XDG_CURRENT_DESKTOP ?? '?',
    ozonePlatform: app.commandLine.getSwitchValue('ozone-platform') || '(default)',
    scaleFactor: display.scaleFactor,
    displaySize: `${display.size.width}×${display.size.height}`,
    gpuDevice: gpu?.gpuDevice?.find((d) => d.active) ?? gpu?.gpuDevice?.[0] ?? null,
    gpuFeatures: app.getGPUFeatureStatus(),
    tour: process.env.S1_TOUR === '1',
  };
  log('info', JSON.stringify(info));

  const win = new BrowserWindow({
    title: 'career-aid spike S1',
    width: 1280,
    height: 800,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // CSP violations and library errors show up here: they are findings.
  win.webContents.on('console-message', (e) => {
    if (e.level === 'warning' || e.level === 'error') log(`renderer ${e.level}:`, e.message);
  });
  win.webContents.on('render-process-gone', (_e, d) => log('renderer gone', JSON.stringify(d)));
  app.on('child-process-gone', (_e, d) => log('child gone', JSON.stringify(d)));

  if (info.tour) {
    const dir = join(import.meta.dirname, 'results', 'screenshots');
    await mkdir(dir, { recursive: true });
    win.on('page-title-updated', async (e, title) => {
      e.preventDefault();
      if (!title.startsWith('tour:')) return;
      const name = title.slice(5);
      if (name === 'done') return app.quit();
      const image = await win.webContents.capturePage();
      await writeFile(join(dir, `${name}.png`), image.toPNG());
      log('screenshot', name);
    });
  }

  await win.loadURL(`${ORIGIN}/index.html#${encodeURIComponent(JSON.stringify(info))}`);
  log('loaded; sandboxed renderer pid', win.webContents.getOSProcessId());
});

app.on('window-all-closed', () => app.quit());
