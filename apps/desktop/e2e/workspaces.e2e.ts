// Workspaces (spec §15, decision 0044): the switcher opens another known folder and the first
// one's lock is released; the window title names the workspace; Settings → Workspaces lists the
// known folders and forgets one without touching its files.
import { access, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { accessibilityViolations, answerFolderDialog, expect, test } from './fixtures';

test.use({ workspace: 'none' });

let scratch = '';
test.beforeEach(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'career-aid-e2e-workspaces-'));
});
test.afterEach(async () => {
  await rm(scratch, { recursive: true, force: true });
});

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

test('switch between two workspaces; the first one’s lock is released', async ({ app, page }) => {
  const first = join(scratch, 'first');
  const second = join(scratch, 'second');
  await mkdir(first);
  await mkdir(second);

  // The first workspace, from the welcome screen.
  await answerFolderDialog(app, first);
  await page.getByRole('button', { name: 'Choose folder…' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  await expect(page).toHaveTitle(/ — career-aid$/);
  expect(await exists(join(first, '.lock'))).toBe(true);

  // The second, from the switcher: the first closes once it has opened.
  const switcher = page.getByRole('button', { name: /^Workspace .*: switch or manage/ });
  await answerFolderDialog(app, second);
  await switcher.click();
  await page.getByRole('menuitem', { name: 'Create a new workspace…' }).click();
  await expect(switcher).toContainText('second');
  await expect.poll(() => exists(join(first, '.lock'))).toBe(false);
  expect(await exists(join(second, '.lock'))).toBe(true);

  // Back to the first, from the menu's list.
  await switcher.click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: /Open now/ })).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);
  await menu.getByRole('menuitem', { name: /Last opened/ }).click();
  await expect(switcher).toContainText('first');
  await expect.poll(() => exists(join(second, '.lock'))).toBe(false);
  expect(await exists(join(first, '.lock'))).toBe(true);
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  const title = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]?.getTitle(),
  );
  expect(title).toMatch(/^.+ — career-aid$/);
});

test('Settings → Workspaces forgets a workspace and keeps its files', async ({ app, page }) => {
  const first = join(scratch, 'first');
  const second = join(scratch, 'second');
  await mkdir(first);
  await mkdir(second);
  await answerFolderDialog(app, first);
  await page.getByRole('button', { name: 'Choose folder…' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();

  const switcher = page.getByRole('button', { name: /^Workspace .*: switch or manage/ });
  await switcher.click();
  await page.getByRole('menuitem', { name: 'Manage workspaces' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Workspaces' })).toBeVisible();

  await answerFolderDialog(app, second);
  await page.getByRole('button', { name: 'Create a new workspace…' }).click();
  await expect(switcher).toContainText('second');
  // Creating leads Home; the list is one click away.
  await switcher.click();
  await page.getByRole('menuitem', { name: 'Manage workspaces' }).click();

  const list = page.getByRole('list', { name: 'Workspaces' });
  await expect(list.getByRole('article')).toHaveCount(2);
  const other = list.getByRole('article').filter({ hasText: first });
  // The open one can't be forgotten; the other can.
  await expect(
    list.getByRole('article').filter({ hasText: second }).getByRole('button', { name: 'Forget' }),
  ).toHaveCount(0);
  expect(await accessibilityViolations(page)).toEqual([]);
  await other.getByRole('button', { name: 'Forget' }).click();
  await expect(list.getByRole('article')).toHaveCount(1);
  expect(await exists(join(first, 'career-aid.json'))).toBe(true);
});
