// The Electron security baseline (spec §3, MUST). Every item has a test here;
// coding agents keep them green and never weaken the settings to pass.
import { join, sep } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import {
  APP_ENTRY_URL,
  APP_ORIGIN,
  APP_SCHEME,
  DEV_CSP,
  PRIVILEGED_SCHEMES,
  RELEASE_CSP,
  appOriginFor,
  appResponse,
  devServerUrlFor,
  isSameOrigin,
  resolveAppFile,
} from './app-protocol';
import { E2E_FUSES, RELEASE_FUSES } from './fuses';
import { hardenSession, hardenWebContents, type HardenOptions } from './harden';
import { isAllowedSender, type IpcSender } from './ipc/sender';
import { sandboxRefusal } from './sandbox-guard';
import { webPreferences } from './web-preferences';

const noLog = () => {};

describe('renderer web preferences', () => {
  const prefs = webPreferences('/app/out/preload/index.cjs');

  it('sandboxes the renderer and isolates its context, with no Node integration', () => {
    expect(prefs).toMatchObject({
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      experimentalFeatures: false,
      enableBlinkFeatures: '',
      navigateOnDragDrop: false,
      spellcheck: false,
    });
  });

  it('loads only the given preload script', () => {
    expect(prefs.preload).toBe('/app/out/preload/index.cjs');
  });
});

describe('app:// protocol', () => {
  it('is registered as a standard, secure scheme without bypassing CSP', () => {
    expect(PRIVILEGED_SCHEMES).toEqual([
      {
        scheme: APP_SCHEME,
        privileges: { standard: true, secure: true, supportFetchAPI: true },
      },
    ]);
    expect(APP_ORIGIN).toBe('app://career-aid');
    expect(APP_ENTRY_URL).toBe('app://career-aid/index.html');
  });

  const root = join(sep, 'app', 'out', 'renderer');

  it('maps app URLs to files inside the renderer folder', () => {
    expect(resolveAppFile(root, 'app://career-aid/index.html')).toBe(join(root, 'index.html'));
    expect(resolveAppFile(root, 'app://career-aid/assets/a.js?v=1')).toBe(
      join(root, 'assets', 'a.js'),
    );
    expect(resolveAppFile(root, 'app://career-aid/')).toBe(join(root, 'index.html'));
    // The URL parser resolves dot segments at the origin, so this stays inside the folder.
    expect(resolveAppFile(root, 'app://career-aid/../main/index.js')).toBe(
      join(root, 'main', 'index.js'),
    );
    expect(resolveAppFile(root, 'app://career-aid/%2e%2e/etc/passwd')).toBe(
      join(root, 'etc', 'passwd'),
    );
  });

  it('serves files whose names merely start with two dots', () => {
    expect(resolveAppFile(root, 'app://career-aid/..hidden.js')).toBe(join(root, '..hidden.js'));
  });

  it('names a content type for every asset a Vite build emits', async () => {
    const read = () => Promise.resolve(Buffer.from(''));
    for (const ext of [
      'html',
      'js',
      'mjs',
      'css',
      'json',
      'map',
      'wasm',
      'svg',
      'png',
      'jpg',
      'jpeg',
      'gif',
      'webp',
      'ico',
      'woff',
      'woff2',
      'ttf',
      'txt',
    ]) {
      const response = await appResponse(root, `app://career-aid/a.${ext}`, read, noLog);
      expect(response.headers.get('content-type'), ext).not.toBe('application/octet-stream');
    }
  });

  it('refuses anything outside it: traversal, other hosts, other schemes', () => {
    for (const url of [
      'app://career-aid/..%2f..%2fetc%2fpasswd',
      'app://career-aid/a%00.html',
      'app://other-host/index.html',
      'file:///etc/passwd',
      'https://career-aid/index.html',
    ]) {
      expect(resolveAppFile(root, url), url).toBeNull();
    }
  });

  it('serves every file with the strict CSP and a content type', async () => {
    const readFile = vi.fn(() => Promise.resolve(Buffer.from('<html></html>')));
    const response = await appResponse(root, 'app://career-aid/index.html', readFile, noLog);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toBe(RELEASE_CSP);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(readFile).toHaveBeenCalledWith(join(root, 'index.html'));
  });

  it('answers 404 for refused or missing files, without reading outside the folder', async () => {
    const missing = Object.assign(new Error('missing'), { code: 'ENOENT' });
    const readFile = vi.fn(() => Promise.reject(missing));

    expect((await appResponse(root, 'app://career-aid/..%2f..%2fx', readFile, noLog)).status).toBe(
      404,
    );
    expect((await appResponse(root, 'app://career-aid/nope.js', readFile, noLog)).status).toBe(404);
    expect(readFile).toHaveBeenCalledTimes(1);
  });

  it('answers 404 for a folder or a path through a file, without logging', async () => {
    const log = vi.fn<(line: string) => void>();
    for (const code of ['EISDIR', 'ENOTDIR']) {
      const error = Object.assign(new Error(code), { code });
      const response = await appResponse(
        root,
        'app://career-aid/assets',
        () => Promise.reject(error),
        log,
      );
      expect(response.status, code).toBe(404);
    }
    expect(log).not.toHaveBeenCalled();
  });

  it('answers 500 for a file it cannot read, and logs the code and the file', async () => {
    const denied = Object.assign(new Error('denied'), { code: 'EACCES' });
    const log = vi.fn<(line: string) => void>();
    const response = await appResponse(
      root,
      'app://career-aid/assets/a.js',
      () => Promise.reject(denied),
      log,
    );

    expect(response.status).toBe(500);
    expect(response.headers.get('content-security-policy')).toBe(RELEASE_CSP);
    expect(log.mock.calls).toEqual([
      [`app:// read failed: Error EACCES ${join('assets', 'a.js')}`],
    ]);
  });
});

describe("the app's own origin", () => {
  it('uses the dev server only when unpackaged under electron-vite dev', () => {
    const env = { ELECTRON_RENDERER_URL: 'http://localhost:5173/' };
    expect(devServerUrlFor({ isPackaged: true, env })).toBeUndefined();
    expect(devServerUrlFor({ isPackaged: false, env: {} })).toBeUndefined();
    expect(devServerUrlFor({ isPackaged: false, env })).toBe('http://localhost:5173/');
  });

  it('is app://career-aid, or the dev server origin when there is one', () => {
    expect(appOriginFor(undefined)).toBe(APP_ORIGIN);
    expect(appOriginFor('http://localhost:5173/')).toBe('http://localhost:5173');
  });

  it('matches exact origins only', () => {
    expect(isSameOrigin(APP_ORIGIN, 'app://career-aid/index.html')).toBe(true);
    for (const url of [
      'app://career-aid.evil/x',
      'app://career-aidx/',
      'app://other/',
      'https://career-aid/',
      'not a url',
    ]) {
      expect(isSameOrigin(APP_ORIGIN, url), url).toBe(false);
    }
    expect(isSameOrigin('http://localhost:5173', 'http://localhost:5174/')).toBe(false);
  });
});

describe('content security policy', () => {
  const directives = (csp: string): Record<string, string[]> =>
    Object.fromEntries(
      csp.split(';').map((directive) => {
        const [name = '', ...sources] = directive.trim().split(/\s+/);
        return [name, sources];
      }),
    );

  it('is strict in release builds', () => {
    expect(directives(RELEASE_CSP)).toEqual({
      'default-src': ["'none'"],
      'script-src': ["'self'"],
      'style-src': ["'self'"],
      'img-src': ["'self'", 'data:'],
      'font-src': ["'self'"],
      'connect-src': ["'self'"],
      'base-uri': ["'none'"],
      'form-action': ["'none'"],
      'frame-ancestors': ["'none'"],
      'object-src': ["'none'"],
    });
    expect(RELEASE_CSP).not.toMatch(/unsafe|\*/);
  });

  it('relaxes only what the dev server needs', () => {
    const dev = directives(DEV_CSP);
    expect(dev['default-src']).toEqual(["'none'"]);
    expect(dev['object-src']).toEqual(["'none'"]);
    expect(DEV_CSP).not.toMatch(/unsafe-eval|(^|\s)\*(\s|;|$)/);
  });
});

type Listener = (...args: unknown[]) => void;

type Handler = (...args: unknown[]) => unknown;

function fakeSession() {
  const handlers: Record<string, Handler> = {};
  const setter = (name: string) => (h: Handler) => (handlers[name] = h);
  const session = {
    setPermissionRequestHandler: setter('request'),
    setPermissionCheckHandler: setter('check'),
    setDevicePermissionHandler: setter('device'),
    setDisplayMediaRequestHandler: setter('display'),
  };
  return { session, handlers };
}

function fakeWebContents() {
  const listeners: Record<string, Listener> = {};
  let windowOpen: ((d: { url: string }) => unknown) | undefined;
  const contents = {
    on: (event: string, l: Listener) => {
      listeners[event] = l;
      return contents;
    },
    setWindowOpenHandler: (h: (d: { url: string }) => unknown) => (windowOpen = h),
  };
  const event = (url = '') => ({ url, preventDefault: vi.fn() });
  return { contents, listeners, event, open: (url: string) => windowOpen?.({ url }) };
}

describe('session', () => {
  it('denies every permission request, check, device and screen capture', () => {
    const { session, handlers } = fakeSession();
    hardenSession(session as never);

    const callback = vi.fn();
    handlers['request']?.({}, 'media', callback);
    expect(callback).toHaveBeenCalledWith(false);
    for (const permission of ['clipboard-read', 'notifications', 'geolocation', 'openExternal']) {
      expect(handlers['check']?.({}, permission)).toBe(false);
    }
    expect(handlers['device']?.({})).toBe(false);

    const display = vi.fn();
    handlers['display']?.({}, display);
    expect(display).toHaveBeenCalledWith(null);
  });
});

describe('web contents', () => {
  const setup = () => {
    const fake = fakeWebContents();
    const options: HardenOptions = {
      isAppUrl: (url: string) => isSameOrigin(APP_ORIGIN, url),
      openExternal: vi.fn(),
    };
    hardenWebContents(fake.contents as never, options);
    return { ...fake, options };
  };

  it('blocks navigation and redirects away from the app', () => {
    const { listeners, event } = setup();
    for (const name of ['will-navigate', 'will-redirect', 'will-frame-navigate']) {
      const away = event('https://example.com/');
      listeners[name]?.(away);
      expect(away.preventDefault, name).toHaveBeenCalled();

      const inside = event(`${APP_ORIGIN}/index.html`);
      listeners[name]?.(inside);
      expect(inside.preventDefault, name).not.toHaveBeenCalled();
    }
  });

  it('never opens a new window; https and mailto links go to the system instead', () => {
    const { open, options } = setup();
    expect(open('https://example.com/job/1')).toEqual({ action: 'deny' });
    expect(open('mailto:hr@example.com')).toEqual({ action: 'deny' });
    expect(options.openExternal).toHaveBeenCalledTimes(2);

    for (const url of [
      'http://example.com',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'app://career-aid/x',
      'smb://host/share',
    ]) {
      expect(open(url)).toEqual({ action: 'deny' });
    }
    expect(options.openExternal).toHaveBeenCalledTimes(2);
  });

  it('refuses webviews', () => {
    const { listeners, event } = setup();
    const attach = event();
    listeners['will-attach-webview']?.(attach, {}, { src: 'app://career-aid/index.html' });
    expect(attach.preventDefault).toHaveBeenCalled();
  });
});

describe('IPC sender check', () => {
  const isAppUrl = (url: string) => isSameOrigin(APP_ORIGIN, url);
  const top = { url: `${APP_ORIGIN}/index.html`, parent: null };

  it("accepts the top frame of the app's own page", () => {
    expect(isAllowedSender(isAppUrl, { senderFrame: top })).toBe(true);
  });

  it.each([
    ['another origin', { url: 'https://example.com/', parent: null }],
    ['a look-alike host', { url: 'app://career-aid.example.com/', parent: null }],
    ['a file: page', { url: 'file:///app/out/renderer/index.html', parent: null }],
    ['an empty url', { url: '', parent: null }],
    ['a sub-frame, even of the app', { url: `${APP_ORIGIN}/index.html`, parent: top }],
    ['a frame that is gone', null],
  ])('rejects %s', (_name, senderFrame: IpcSender['senderFrame']) => {
    expect(isAllowedSender(isAppUrl, { senderFrame })).toBe(false);
  });
});

describe('fuses', () => {
  it('lock Node features down in release builds', () => {
    expect(RELEASE_FUSES).toEqual({
      runAsNode: false,
      enableCookieEncryption: true,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      enableEmbeddedAsarIntegrityValidation: true,
      onlyLoadAppFromAsar: true,
      loadBrowserProcessSpecificV8Snapshot: false,
      grantFileProtocolExtraPrivileges: false,
    });
  });

  it('differ in the E2E build only by the inspect arguments Playwright needs', () => {
    expect(E2E_FUSES).toEqual({ ...RELEASE_FUSES, enableNodeCliInspectArguments: true });
  });
});

describe('Chromium sandbox', () => {
  const launch = (switches: string[] = [], env: NodeJS.ProcessEnv = {}, languages = ['en-GB']) => ({
    hasSwitch: (name: string) => switches.includes(name),
    env,
    preferredLanguages: languages,
  });

  it('lets the app start when the sandbox is on', () => {
    expect(sandboxRefusal(launch())).toBeNull();
    expect(sandboxRefusal(launch(['disable-setuid-sandbox']))).toBeNull();
  });

  it.each([
    'no-sandbox',
    'disable-namespace-sandbox',
    'disable-seccomp-filter-sandbox',
    'disable-gpu-sandbox',
  ])('refuses to start with --%s and says how to fix it', (name) => {
    const refusal = sandboxRefusal(launch([name]));
    expect(refusal?.title).toMatch(/sandbox/);
    expect(refusal?.message).toMatch(/AppArmor/);
  });

  it('refuses ELECTRON_DISABLE_SANDBOX', () => {
    expect(sandboxRefusal(launch([], { ELECTRON_DISABLE_SANDBOX: '1' }))).not.toBeNull();
  });

  it('explains it in German when the system prefers German, with Swiss spelling', () => {
    const refusal = sandboxRefusal(launch(['no-sandbox'], {}, ['de-CH', 'en-US']));
    expect(refusal?.title).toMatch(/Sandbox/);
    expect(refusal?.title).not.toMatch(/ß/);
    expect(refusal?.message).not.toMatch(/ß/);
  });
});
