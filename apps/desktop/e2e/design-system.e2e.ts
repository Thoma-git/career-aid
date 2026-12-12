// The design system in the packaged app: theme switch, bundled font under the CSP, no dev pages.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { accessibilityViolations, expect, goTo, test } from './fixtures';

type Page = import('@playwright/test').Page;

const isDark = (page: Page) =>
  page.evaluate(() => document.documentElement.classList.contains('dark'));

/** Opens Settings › Appearance and picks a theme there. */
async function chooseTheme(page: Page, choice: 'Light' | 'Dark') {
  await goTo(page, '/settings/appearance');
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: choice }).click();
  await expect.poll(() => isDark(page)).toBe(choice === 'Dark');
}

test('the theme follows the OS until a choice is made, and the choice is kept', async ({
  page,
}) => {
  await goTo(page, '/settings/appearance');
  const theme = page.getByRole('group', { name: 'Theme' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => isDark(page)).toBe(true);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => isDark(page)).toBe(false);

  await theme.getByRole('button', { name: 'Dark' }).click();
  await expect.poll(() => isDark(page)).toBe(true);
  await page.reload();
  // theme-init.js sets the class before the bundle runs.
  expect(await isDark(page)).toBe(true);
  await expect(theme.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
});

for (const choice of ['Light', 'Dark'] as const) {
  test(`Settings has no WCAG 2.2 AA violations in ${choice.toLowerCase()} (axe)`, async ({
    page,
  }) => {
    await chooseTheme(page, choice);
    expect(await accessibilityViolations(page)).toEqual([]);
  });
}

test('Inter loads from the app bundle under the CSP', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts]
      .filter((font) => font.status === 'loaded')
      .map((font) => font.family.replaceAll('"', ''));
  });
  expect(fonts).toContain('Inter Variable');
  expect(
    await page.evaluate(() => getComputedStyle(document.body).fontFamily.split(',')[0]),
  ).toMatch(/Inter Variable/);
});

test('the release build has no kitchen-sink page', async ({ page }) => {
  // The packaged renderer: the dev route is an unknown page.
  await goTo(page, '/dev/kitchen-sink');
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Kitchen sink' })).toHaveCount(0);

  // And the built files: the bundler dropped the chunk.
  const assets = join(import.meta.dirname, '..', 'out', 'renderer', 'assets');
  const scripts = readdirSync(assets).filter((file) => file.endsWith('.js'));
  expect(scripts.length).toBeGreaterThan(0);
  for (const file of scripts) {
    expect(readFileSync(join(assets, file), 'utf8'), file).not.toMatch(/kitchen/i);
  }
});

test('a button shows a pressed overlay while held down', async ({ page }) => {
  // The not-found page's "Go to Home" is a Button rendered as a link; the release build has no
  // kitchen sink, so this is the button E2E can reach. The overlay rule is the same for every variant.
  await goTo(page, '/no-such-page');
  const button = page.getByRole('link', { name: 'Go to Home' });
  await expect(button).toBeVisible();
  const overlay = () => button.evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(await overlay()).toBe('none');

  await button.hover();
  await page.mouse.down();
  expect(await overlay()).toMatch(/^linear-gradient/);
  await page.mouse.up();
});

test('a ghost button hovered in dark gets the full muted fill', async ({ page }) => {
  // The release build's only ghost button lives in a toast, so this lays a button with button.tsx's
  // halved-hover class into the page; the bundle carries that class because button.tsx uses it.
  await chooseTheme(page, 'Dark');
  await page.evaluate(() => {
    const ghost = document.createElement('button');
    ghost.id = 'ghost-probe';
    ghost.className = 'hover:bg-muted dark:hover:bg-muted/50';
    ghost.textContent = 'Ghost';
    document.body.append(ghost);
  });
  const probe = page.locator('#ghost-probe');
  await probe.hover();
  const [fill, muted] = await probe.evaluate((el) => {
    const swatch = document.createElement('div');
    swatch.style.backgroundColor = 'var(--muted)';
    document.body.append(swatch);
    const colours = [
      getComputedStyle(el).backgroundColor,
      getComputedStyle(swatch).backgroundColor,
    ];
    swatch.remove();
    return colours;
  });
  expect(fill).toBe(muted);
});
