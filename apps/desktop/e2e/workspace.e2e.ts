// First run (spec §4, decision 0041): the welcome screen creates a data folder, refuses the app's
// own folder, opens the example data with its banner, and says why an open didn't work.
import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import {
  EXECUTABLE,
  accessibilityViolations,
  answerFolderDialog,
  expect,
  goTo,
  test,
} from './fixtures';

test.use({ workspace: 'none' });

let scratch = '';
test.beforeEach(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'career-aid-e2e-folder-'));
});
test.afterEach(async () => {
  await rm(scratch, { recursive: true, force: true });
});

test('a fresh start shows the welcome screen, and every page leads there', async ({ page }) => {
  await expect(
    page.getByRole('heading', { level: 1, name: 'Your job search, in one place' }),
  ).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
  await goTo(page, '/inbox');
  await expect(page).toHaveURL(/#\/welcome$/);
  expect(await accessibilityViolations(page)).toEqual([]);
});

test('create: an empty folder becomes a data folder and opens on Home', async ({ app, page }) => {
  await answerFolderDialog(app, scratch);
  await page.getByRole('button', { name: 'Choose folder…' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
  await access(join(scratch, 'career-aid.json'));
});

test('create: the app refuses its own folder, inline under the choice', async ({ app, page }) => {
  // A packaged build has no source tree: its install folder is what it refuses.
  await answerFolderDialog(app, join(dirname(EXECUTABLE), 'resources'));
  await page.getByRole('button', { name: 'Choose folder…' }).click();
  const create = page.getByRole('region', { name: 'Create a new data folder' });
  await expect(create.getByText('This folder belongs to career-aid itself.')).toBeVisible();
  await expect(page).toHaveURL(/#\/welcome$/);
  expect(await accessibilityViolations(page)).toEqual([]);
});

test('open: a folder without a manifest is explained, and a cancelled dialog says nothing', async ({
  app,
  page,
}) => {
  await answerFolderDialog(app, scratch);
  await page.getByRole('button', { name: 'Open folder…' }).click();
  const open = page.getByRole('region', { name: 'Open an existing data folder' });
  await expect(open.getByText("This isn't a career-aid data folder.")).toBeVisible();

  await answerFolderDialog(app, null);
  await page.getByRole('button', { name: 'Open folder…' }).click();
  await expect(open.getByRole('alert')).toHaveCount(0);
});

test('the example data opens with the demo banner, which leads back to the welcome screen', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Try with example data (Jane Doe)' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  const banner = page.getByRole('status').filter({ hasText: 'Example data.' });
  await expect(banner).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);

  await banner.getByRole('button', { name: 'Create your own workspace' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Your job search, in one place' }),
  ).toBeVisible();
  await goTo(page, '/');
  await expect(page).toHaveURL(/#\/welcome$/);
});
