// The app fails any test that logs a page error (fixtures.ts), so these also prove a clean start.
import { expect, test } from './fixtures';

test('the window opens on Home inside the shell, with the sidebar visible', async ({ page }) => {
  await expect(page).toHaveURL(/^app:\/\/career-aid\/index\.html(#\/)?$/);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
});

test('the app reaches core over IPC', async ({ page }) => {
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('link', { name: 'About' }).click();
  // The version comes from system.info: preload, link and sender check work in the fused build.
  await expect(page.getByText(/^Version \d+\.\d+\.\d+/)).toBeVisible();
});

test('the renderer has no Node and only the IPC link (security baseline)', async ({ page }) => {
  const globals = await page.evaluate(() => ({
    node: [typeof process, typeof require, typeof module],
    bridge: Object.keys(globalThis).filter((key) => /trpc|electron|ipc/i.test(key)),
  }));
  expect(globals).toEqual({
    node: ['undefined', 'undefined', 'undefined'],
    bridge: ['electronTRPC'],
  });
});
