// Launches the E2E-fused build (decision 0018: only it allows Playwright's inspector) in a
// throwaway home, so the app's data, caches and single-instance lock never touch a real profile.
// `pnpm e2e` also runs inside `dbus-run-session`, so the app never sees the desktop's D-Bus session.
// Decision 0021.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import {
  _electron as electron,
  test as base,
  type ElectronApplication,
  type Page,
} from '@playwright/test';

export const EXECUTABLE = join(import.meta.dirname, '../release/e2e/linux-unpacked/career-aid');

// Headless by default, so no window pops up; CI shows it on Xvfb with E2E_HEADED=1.
const headed = process.env['E2E_HEADED'] === '1';

/**
 * The environment of a launch in a throwaway `home`: the OS language the app sees (a BCP 47 tag)
 * and every XDG folder inside that home, so nothing touches the developer's own profile.
 */
export function launchEnv(home: string, systemLanguage: string): Record<string, string> {
  const posixLocale = systemLanguage.replace('-', '_');
  return {
    ...(process.env as Record<string, string>),
    LANG: `${posixLocale}.UTF-8`,
    LANGUAGE: posixLocale,
    LC_ALL: '',
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_DATA_HOME: join(home, '.local/share'),
    XDG_STATE_HOME: join(home, '.local/state'),
    XDG_CACHE_HOME: join(home, '.cache'),
  };
}

interface Fixtures {
  app: ElectronApplication;
  /** The app's first window. */
  page: Page;
  /**
   * Console errors and uncaught exceptions in the app's pages, from launch on. Any entry fails
   * the test when it ends, unless the test sets `test.use({ allowPageErrors: true })`.
   */
  pageErrors: string[];
  allowPageErrors: boolean;
  /** The OS language the app sees (a BCP 47 tag); English unless a test sets it. */
  systemLanguage: string;
  /**
   * What the page fixture opens: the example data through the welcome screen (the default, so
   * shell tests start inside the shell), or nothing, leaving the welcome screen.
   */
  workspace: 'demo' | 'none';
}

export const test = base.extend<Fixtures>({
  allowPageErrors: [false, { option: true }],
  systemLanguage: ['en-US', { option: true }],
  workspace: ['demo', { option: true }],

  pageErrors: async ({ allowPageErrors }, use) => {
    const errors: string[] = [];
    await use(errors);
    if (!allowPageErrors && errors.length > 0) {
      throw new Error(`The app logged errors:\n${errors.join('\n')}`);
    }
  },

  app: async ({ pageErrors, systemLanguage }, use, testInfo) => {
    const home = await mkdtemp(join(tmpdir(), 'career-aid-e2e-'));
    try {
      const app = await electron.launch({
        executablePath: EXECUTABLE,
        // Playwright adds --no-sandbox unless told otherwise; the app refuses it (decision 0025).
        chromiumSandbox: true,
        // The developer's own locale must not change what the tests see (spec §15: the app follows it).
        args: [`--lang=${systemLanguage}`, ...(headed ? [] : ['--ozone-platform=headless'])],
        env: launchEnv(home, systemLanguage),
      });
      try {
        // Context-wide listeners, attached before the first page has run any script.
        const context = app.context();
        context.on('console', (message) => {
          if (message.type() === 'error') pageErrors.push(message.text());
        });
        context.on('weberror', (error) => pageErrors.push(error.error().message));
        await context.tracing.start({ screenshots: true, snapshots: true });

        await use(app);

        const failed = testInfo.status !== testInfo.expectedStatus;
        await context.tracing.stop(failed ? { path: testInfo.outputPath('trace.zip') } : {});
      } finally {
        await app.close();
      }
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  },

  page: async ({ app, workspace }, use) => {
    const page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    // A fresh home knows no folder: the app starts on the welcome screen (decision 0041).
    await page.locator('main h1').first().waitFor();
    if (workspace === 'demo') {
      await page
        .getByRole('button', { name: /^(Try with example data|Mit Beispieldaten)/ })
        .click();
      // The shell is mounted, so its keyboard shortcuts listen: a key pressed earlier is lost.
      await page.locator('nav').first().waitFor();
    }
    // The window renders frames before a test starts. Some page events run only in a frame, such
    // as a media query's `change` after `emulateMedia`. The window is shown at `ready-to-show` (or after
    // the 3 s fallback in show-window.ts), and on a cold CI runner its first frames came seconds after the DOM was ready (M0.14a).
    await base.step(
      'the window renders frames',
      () =>
        page.evaluate(
          () =>
            new Promise<void>((resolve) => {
              requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                  resolve();
                });
              });
            }),
        ),
      { timeout: 15_000 },
    );
    await use(page);
  },
});

type Violation = Awaited<ReturnType<AxeBuilder['analyze']>>['violations'][number];

/**
 * axe's WCAG 2.2 AA findings for the page. Legacy mode runs axe inside the page: Electron can't open
 * the helper page axe's default mode uses for cross-origin frames, and the CSP allows no frames.
 * Base UI's focus guards are left out: while a popup is open, it puts empty `aria-hidden` spans
 * with `tabindex="0"` at its edges, which pass focus straight on to the popup or the trigger, so a
 * screen reader never lands on them. axe can't tell them from content, and nothing else is skipped.
 */
export async function accessibilityViolations(page: Page): Promise<Violation[]> {
  const results = await new AxeBuilder({ page })
    .setLegacyMode(true)
    .exclude('[data-base-ui-focus-guard]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results.violations;
}

export { expect } from '@playwright/test';

/**
 * Makes the next folder dialogs answer `path` (or cancel, for null). The dialog runs in the main
 * process (decision 0041); the E2E build allows Playwright to reach it there.
 */
export async function answerFolderDialog(app: ElectronApplication, path: string | null) {
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: picked === null, filePaths: picked === null ? [] : [picked] });
  }, path);
}

/** Opens a route through the hash history (decision 0023), as a deep link or a reload would. */
export async function goTo(page: Page, path: string): Promise<void> {
  await page.evaluate((hash) => {
    location.hash = hash;
  }, `#${path}`);
}
