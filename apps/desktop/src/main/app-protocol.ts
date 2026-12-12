// The app:// protocol serves the renderer's built files (spec §3: never file://).
import { extname, isAbsolute, join, normalize, relative, sep } from 'node:path';

import type { CustomScheme } from 'electron';

import { errorTag } from './error-tag';

export const APP_SCHEME = 'app';
export const APP_ORIGIN = `${APP_SCHEME}://career-aid`;
export const APP_ENTRY_URL = `${APP_ORIGIN}/index.html`;

/** Registered before `ready`. Standard + secure gives the pages an origin; CSP stays in force. */
export const PRIVILEGED_SCHEMES: CustomScheme[] = [
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
];

const csp = (directives: Record<string, string>) =>
  Object.entries(directives)
    .map(([name, value]) => `${name} ${value}`)
    .join('; ');

const STRICT = {
  'default-src': "'none'",
  'script-src': "'self'",
  'style-src': "'self'",
  'img-src': "'self' data:",
  'font-src': "'self'",
  'connect-src': "'self'",
  'base-uri': "'none'",
  'form-action': "'none'",
  'frame-ancestors': "'none'",
  'object-src': "'none'",
};

export const RELEASE_CSP = csp(STRICT);

/** Only for the unpackaged app on the Vite dev server: React refresh's inline preamble and HMR. */
export const DEV_CSP = csp({
  ...STRICT,
  'script-src': "'self' 'unsafe-inline'",
  'style-src': "'self' 'unsafe-inline'",
  'connect-src': "'self' ws://localhost:*",
});

// Responses carry `nosniff`, so scripts and wasm need their exact type. A fixed table, not
// net.fetch on file:// URLs: Chromium takes those types from the system MIME database,
// which differs between Linux machines.
const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

/** `scheme://host` of a URL, or null when it doesn't parse. (`URL.origin` is "null" for custom schemes.) */
function originOf(url: string): string | null {
  try {
    const { protocol, host } = new URL(url);
    return `${protocol}//${host}`;
  } catch {
    return null;
  }
}

/** The Vite dev server URL, only when the app runs unpackaged under `electron-vite dev`. */
export function devServerUrlFor(app: {
  isPackaged: boolean;
  env: Record<string, string | undefined>;
}): string | undefined {
  return app.isPackaged ? undefined : app.env['ELECTRON_RENDERER_URL'];
}

/** The origin the app's pages come from: app://career-aid, or the dev server's. */
export function appOriginFor(devServerUrl: string | undefined): string {
  return (devServerUrl && originOf(devServerUrl)) || APP_ORIGIN;
}

/** True when `url` is on exactly `origin`; prefixes and look-alike hosts don't count. */
export function isSameOrigin(origin: string, url: string): boolean {
  return originOf(url) === origin;
}

/** The file under `root` that an app:// URL names, or null for anything outside it. */
export function resolveAppFile(root: string, url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (`${parsed.protocol}//${parsed.host}` !== APP_ORIGIN) return null;

  let path: string;
  try {
    path = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }
  if (path.includes('\0')) return null;
  if (path === '/') path = '/index.html';

  const file = normalize(join(root, path));
  const rel = relative(root, file);
  const outside = rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel);
  return outside ? null : file;
}

/** Read errors that mean the URL names no file: missing, a folder, or a path through a file. */
const NOT_FOUND = new Set(['ENOENT', 'EISDIR', 'ENOTDIR']);

/**
 * Answers one app:// request; every response carries the release CSP. A missing file is a 404;
 * any other read error is a 500 and is logged, because it means a damaged install.
 */
export async function appResponse(
  root: string,
  url: string,
  readFile: (path: string) => Promise<Uint8Array>,
  log: (line: string) => void,
): Promise<Response> {
  const headers = { 'Content-Security-Policy': RELEASE_CSP, 'X-Content-Type-Options': 'nosniff' };
  const file = resolveAppFile(root, url);
  if (file === null) return new Response(null, { status: 404, headers });
  try {
    const body = await readFile(file);
    const type = CONTENT_TYPES[extname(file)] ?? 'application/octet-stream';
    return new Response(body, { status: 200, headers: { ...headers, 'Content-Type': type } });
  } catch (error) {
    if (NOT_FOUND.has((error as NodeJS.ErrnoException).code ?? '')) {
      return new Response(null, { status: 404, headers });
    }
    log(`app:// read failed: ${errorTag(error)} ${relative(root, file)}`);
    return new Response(null, { status: 500, headers });
  }
}
