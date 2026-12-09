// The UI language (spec §15, decision 0024): German or English, switched in Settings or the
// palette, kept across a reload, and German from the start when the OS is German.
import { accessibilityViolations, expect, goTo, test } from './fixtures';

const lang = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.lang);

test('Settings → Language switches the whole shell to German and back', async ({ page }) => {
  await goTo(page, '/settings/language');
  await page.getByRole('button', { name: 'Deutsch' }).click();

  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await expect(nav.getByRole('link', { name: 'Einstellungen' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Sprache' })).toBeVisible();
  expect(await lang(page)).toBe('de');

  // Kept across a reload.
  await page.reload();
  await expect(nav.getByRole('link', { name: 'Bewerbungen' })).toBeVisible();

  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  expect(await lang(page)).toBe('en');
});

test('the palette switches the language', async ({ page }) => {
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await page.keyboard.press('Control+K');
  await palette.getByRole('combobox').fill('Language: Deutsch');
  await palette.getByRole('option', { name: 'Language: Deutsch' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Start' })).toBeVisible();

  await page.keyboard.press('Control+K');
  const befehle = page.getByRole('dialog', { name: 'Befehlspalette' });
  await befehle.getByRole('combobox').fill('Sprache: English');
  await befehle.getByRole('option', { name: 'Sprache: English' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
});

test.describe('on a German system', () => {
  test.use({ systemLanguage: 'de-CH' });

  test('starts in German', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1, name: 'Start' })).toBeVisible();
    expect(await lang(page)).toBe('de');
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`German pages have no WCAG 2.2 AA violations in ${theme} (axe)`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.classList.contains('dark')))
        .toBe(theme === 'dark');
      for (const [name, path] of [
        ['Start', '/'],
        ['Eingang', '/inbox'],
        ['Bewerbungen', '/tracker'],
        ['Einstellungen', '/settings/language'],
      ] as const) {
        await goTo(page, path);
        await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
        expect(await accessibilityViolations(page), name).toEqual([]);
      }
    });
  }
});
