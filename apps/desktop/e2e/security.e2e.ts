// The security baseline (spec §3) in the running, fused app: security-baseline.test.ts checks
// each setting, these check that index.ts applies them. Decision 0018.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { EXECUTABLE, expect, launchEnv, test } from './fixtures';

test('new windows are denied', async ({ app, page }) => {
  // http:, so a slip in the handler can't hand the link to the system browser.
  expect(await page.evaluate(() => window.open('http://example.com/') === null)).toBe(true);
  expect(app.windows()).toHaveLength(1);
});

test('navigation away from the app is denied', async ({ app, page }) => {
  // The main process records each navigation check (Electron 45 sends will-frame-navigate, not
  // will-navigate, for a script's location change), whether harden.ts refused it, and any commit.
  await app.evaluate(({ BrowserWindow }) => {
    const seen: string[] = [];
    (globalThis as { navigations?: string[] }).navigations = seen;
    const contents = BrowserWindow.getAllWindows()[0]?.webContents;
    const record =
      (name: string) =>
      (event: { url: string; defaultPrevented: boolean }): void => {
        seen.push(`${name} ${event.url} ${event.defaultPrevented ? 'refused' : 'allowed'}`);
      };
    contents?.on('will-navigate', record('will-navigate'));
    contents?.on('will-frame-navigate', record('will-frame-navigate'));
    contents?.on('did-navigate', (_event, url) => seen.push(`navigated ${url}`));
  });
  const navigations = () =>
    app.evaluate(() => (globalThis as { navigations?: string[] }).navigations ?? []);

  await page.evaluate(() => {
    location.href = 'http://example.com/';
  });
  await expect.poll(navigations).toEqual(['will-frame-navigate http://example.com/ refused']);
  expect(await page.evaluate(() => location.href)).toMatch(/^app:\/\/career-aid\//);
});

test('permission requests are denied', async ({ page }) => {
  expect(await page.evaluate(() => Notification.requestPermission())).toBe('denied');
});

test.describe('content security policy', () => {
  // Chromium logs each refusal as a console error, which is what these tests expect.
  test.use({ allowPageErrors: true });

  test('an injected inline script does not run', async ({ page }) => {
    const result = await page.evaluate(
      () =>
        new Promise<{ ran: boolean; directive: string }>((resolve) => {
          document.addEventListener('securitypolicyviolation', (event) => {
            resolve({
              ran: (window as { injected?: boolean }).injected === true,
              directive: event.effectiveDirective,
            });
          });
          const script = document.createElement('script');
          script.textContent = 'window.injected = true;';
          document.body.append(script);
        }),
    );
    expect(result).toEqual({ ran: false, directive: 'script-src-elem' });
  });

  test('the page cannot fetch files or other sites', async ({ page }) => {
    const outcomes = await page.evaluate(async () => {
      const attempt = (url: string) =>
        fetch(url).then(
          () => 'loaded',
          () => 'refused',
        );
      return [await attempt('file:///etc/passwd'), await attempt('http://example.com/')];
    });
    expect(outcomes).toEqual(['refused', 'refused']);
  });

  test('app:// serves the renderer folder only', async ({ page }) => {
    const status = await page.evaluate(async () => {
      const response = await fetch('app://career-aid/..%2f..%2fmain%2findex.js');
      return response.status;
    });
    expect(status).toBe(404);
  });
});

test('the app refuses to start without the Chromium sandbox', () => {
  const home = mkdtempSync(join(tmpdir(), 'career-aid-e2e-'));
  try {
    for (const [args, extraEnv] of [
      [['--no-sandbox'], {}],
      [[], { ELECTRON_DISABLE_SANDBOX: '1' }],
    ] as const) {
      const result = spawnSync(EXECUTABLE, [...args, '--ozone-platform=headless', '--lang=en-US'], {
        env: { ...launchEnv(home, 'en-US'), ...extraEnv },
        encoding: 'utf8',
        timeout: 30_000,
      });
      expect(result.status, args.join(' ') || 'ELECTRON_DISABLE_SANDBOX').toBe(1);
      expect(result.stderr).toContain('can’t start without its sandbox');
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
