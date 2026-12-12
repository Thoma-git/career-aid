// Renderer errors reach the main log by class and code only (M1.0, AGENTS.md logs), and a choice
// that can't be saved is said once.
import { expect, goTo, test } from './fixtures';

test.use({ allowPageErrors: true });

test('a renderer error and a rejection reach the main log without their message', async ({
  app,
  page,
}) => {
  let log = '';
  app.process().stderr?.on('data', (chunk: Buffer) => {
    log += chunk.toString('utf8');
  });

  await page.evaluate(() => {
    setTimeout(() => {
      throw new TypeError('secret-window-text');
    });
    void Promise.reject(new RangeError('secret-rejection-text'));
  });

  await expect.poll(() => log).toContain('renderer error (window): TypeError');
  await expect.poll(() => log).toContain('renderer error (rejection): RangeError');
  expect(log).not.toContain('secret-');
});

test('a theme choice that cannot be saved is warned about once, and still applies', async ({
  page,
}) => {
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await goTo(page, '/settings/appearance');
  await page.getByRole('button', { name: 'Dark' }).click();
  await expect(page.getByText("Your choice couldn't be saved")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true);

  await page.getByRole('button', { name: 'Light' }).click();
  await expect(page.getByText("Your choice couldn't be saved")).toHaveCount(1);
});
