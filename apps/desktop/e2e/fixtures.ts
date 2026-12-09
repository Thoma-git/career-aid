// Launches the E2E-fused build (decision 0018: only it allows Playwright's inspector) in a
// throwaway home, so the app's data, caches and single-instance lock never touch a real profile.
// `pnpm e2e` also runs inside `dbus-run-session`, so the app never sees the desktop's D-Bus session.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  _electron as electron,
  test as base,
  type ElectronApplication,
  type Page,
} from '@playwright/test';

const EXECUTABLE = join(import.meta.dirname, '../release/e2e/linux-unpacked/career-aid');

// Headless by default, so no window pops up; CI shows it on Xvfb with E2E_HEADED=1.
const headed = process.env['E2E_HEADED'] === '1';

interface Fixtures {
  app: ElectronApplication;
  /** The app's first window. */
  page: Page;
  /** Console errors and uncaught exceptions in the app's pages, from launch on. */
  pageErrors: string[];
}

/** Runs every step, even if one throws, then rethrows the first error. */
async function cleanUp(...steps: (() => Promise<unknown>)[]) {
  const errors: unknown[] = [];
  for (const step of steps) await step().catch((error: unknown) => errors.push(error));
  if (errors.length > 0) throw errors[0];
}

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires the destructuring pattern.
  pageErrors: async ({}, use) => {
    await use([]);
  },

  app: async ({ pageErrors }, use, testInfo) => {
    const home = await mkdtemp(join(tmpdir(), 'career-aid-e2e-'));
    let app: ElectronApplication | undefined;
    try {
      app = await electron.launch({
        executablePath: EXECUTABLE,
        args: headed ? [] : ['--ozone-platform=headless'],
        env: {
          ...process.env,
          HOME: home,
          XDG_CONFIG_HOME: join(home, '.config'),
          XDG_DATA_HOME: join(home, '.local/share'),
          XDG_STATE_HOME: join(home, '.local/state'),
          XDG_CACHE_HOME: join(home, '.cache'),
        },
      });
      // Context-wide listeners, attached before the first page has run any script.
      const context = app.context();
      context.on('console', (message) => {
        if (message.type() === 'error') pageErrors.push(message.text());
      });
      context.on('weberror', (error) => pageErrors.push(error.error().message));
      await context.tracing.start({ screenshots: true, snapshots: true });

      await use(app);
    } finally {
      const failed = testInfo.status !== testInfo.expectedStatus;
      const started = app;
      await cleanUp(
        async () => {
          if (started) {
            await started
              .context()
              .tracing.stop(failed ? { path: testInfo.outputPath('trace.zip') } : {});
          }
        },
        async () => {
          await started?.close();
        },
        () => rm(home, { recursive: true, force: true }),
      );
    }
  },

  page: async ({ app }, use) => {
    const page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await use(page);
  },
});

export { expect } from '@playwright/test';
