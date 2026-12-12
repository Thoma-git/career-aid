// The security baseline (spec §3) in the running, fused app: security-baseline.test.ts checks
// each setting, these check that index.ts applies them. Decision 0018.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { EXECUTABLE, expect, test } from './fixtures';

test('new windows are denied', async ({ app, page }) => {
  // http:, so a slip in the handler can't hand the link to the system browser.
  expect(await page.evaluate(() => window.open('http://example.com/') === null)).toBe(true);
  expect(app.windows()).toHaveLength(1);
});

test('navigation away from the app is denied', async ({ page }) => {
  await page.evaluate(() => {
    location.href = 'http://example.com/';
  });
  // The refused navigation never commits, so Playwright's URL and locator assertions would wait
  // for it: the page reports its own state instead, after the refusal has had time to land.
  await page.waitForTimeout(500);
  const after = await page.evaluate(() => ({
    url: location.href,
    sidebar: document.querySelector('nav[aria-label="Main"]') !== null,
  }));
  expect(after.url).toMatch(/^app:\/\/career-aid\//);
  expect(after.sidebar).toBe(true);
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
        env: { ...process.env, ...extraEnv, HOME: home, LANG: 'en_US.UTF-8', LANGUAGE: 'en_US' },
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
