// The app shell (M0.8b): sidebar, routes with empty states, shortcuts, palette, collapse, axe.
import { accessibilityViolations, expect, goTo, test } from './fixtures';

const PAGES = [
  ['Home', '/'],
  ['Inbox', '/inbox'],
  ['Tracker', '/tracker'],
  ['Profile', '/profile'],
  ['CVs', '/cvs'],
  ['Letters', '/letters'],
  ['Documents', '/documents'],
  ['Statistics', '/statistics'],
  ['Settings', '/settings'],
] as const;

test('every sidebar item opens its page and is marked current', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'Main' });
  for (const [name] of PAGES) {
    const link = nav.getByRole('link', { name, exact: true });
    await link.click();
    await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
    await expect(link).toHaveAttribute('aria-current', 'page');
  }
  // Repair Center shows in the sidebar only while there are issues; the palette always lists it.
  await expect(nav.getByRole('link', { name: 'Repair Center' })).toHaveCount(0);
});

test('Settings opens on Workspaces; Language and Appearance have their switches', async ({
  page,
}) => {
  await goTo(page, '/settings');
  await expect(page).toHaveURL(/#\/settings\/workspaces$/);
  // The example data is never in the list of workspaces.
  await expect(page.getByText('No workspaces yet.', { exact: false })).toBeVisible();
  await page.getByRole('link', { name: 'Language' }).click();
  await expect(page.getByRole('group', { name: 'Language' })).toBeVisible();
  await page.getByRole('link', { name: 'Appearance' }).click();
  await expect(page.getByRole('group', { name: 'Theme' })).toBeVisible();
});

test('Ctrl 1–8 and Ctrl , go to the sidebar items', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  await page.keyboard.press('Control+3');
  await expect(page.getByRole('heading', { level: 1, name: 'Tracker' })).toBeVisible();
  await page.keyboard.press('Control+8');
  await expect(page.getByRole('heading', { level: 1, name: 'Statistics' })).toBeVisible();
  await page.keyboard.press('Control+Comma');
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Control+1');
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
});

test('the palette opens with Ctrl K or the search field, and goes to a screen', async ({
  page,
}) => {
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await page.keyboard.press('Control+K');
  await expect(palette).toBeVisible();
  await page.keyboard.type('repair');
  await page.keyboard.press('Enter');
  await expect(palette).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Repair Center' })).toBeVisible();

  await page.getByRole('button', { name: /Search or run a command/ }).click();
  await expect(palette).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
});

test('the palette switches the theme', async ({ page }) => {
  const isDark = () => page.evaluate(() => document.documentElement.classList.contains('dark'));
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  for (const [choice, dark] of [
    ['Dark', true],
    ['Light', false],
  ] as const) {
    await page.keyboard.press('Control+K');
    // Each opening starts from an empty search.
    await expect(palette.getByRole('combobox')).toHaveValue('');
    await palette.getByRole('combobox').fill(`Theme: ${choice}`);
    await palette.getByRole('option', { name: `Theme: ${choice}` }).click();
    await expect(palette).toBeHidden();
    await expect.poll(isDark).toBe(dark);
  }
});

test('below 900 px the sidebar collapses to icons and keeps its names', async ({ app, page }) => {
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setSize(800, 700);
  });
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect
    .poll(() => nav.evaluate((element) => element.getBoundingClientRect().width))
    .toBeLessThan(60);
  // The names stay for screen readers and in the tooltips.
  const inbox = nav.getByRole('link', { name: 'Inbox' });
  await inbox.hover();
  await expect(page.locator('[data-slot=tooltip-content]')).toContainText('Inbox');
  expect(await accessibilityViolations(page)).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`every page has no WCAG 2.2 AA violations in ${theme} (axe)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(theme === 'dark');
    for (const [name, path] of [...PAGES, ['Repair Center', '/repair'] as const]) {
      await goTo(page, path);
      await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
      expect(await accessibilityViolations(page), name).toEqual([]);
    }
  });
}
