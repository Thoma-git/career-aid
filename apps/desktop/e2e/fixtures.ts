// Launches the E2E-fused build (decision 0018: only it allows Playwright's inspector) with its own
// temporary HOME, so the app's data and single-instance lock never touch a real profile.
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
  window: Page;
  /** Console errors and uncaught exceptions of the window, collected from its first load. */
  pageErrors: string[];
}

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires the destructuring pattern.
  app: async ({}, use, testInfo) => {
    const home = await mkdtemp(join(tmpdir(), 'career-aid-e2e-'));
    const app = await electron.launch({
      executablePath: EXECUTABLE,
      args: headed ? [] : ['--ozone-platform=headless'],
      env: { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config') },
    });
    await app.context().tracing.start({ screenshots: true, snapshots: true });
    try {
      await use(app);
    } finally {
      const failed = testInfo.status !== testInfo.expectedStatus;
      await app.context().tracing.stop(failed ? { path: testInfo.outputPath('trace.zip') } : {});
      await app.close();
      await rm(home, { recursive: true, force: true });
    }
  },

  pageErrors: [[], { option: false }],

  window: async ({ app, pageErrors }, use) => {
    const window = await app.firstWindow();
    window.on('console', (message) => {
      if (message.type() === 'error') pageErrors.push(message.text());
    });
    window.on('pageerror', (error) => pageErrors.push(error.message));
    await window.waitForLoadState('domcontentloaded');
    await use(window);
  },
});

export { expect } from '@playwright/test';
