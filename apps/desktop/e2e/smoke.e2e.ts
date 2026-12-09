import AxeBuilder from '@axe-core/playwright';

import { expect, test } from './fixtures';

test('the window opens on the app page and reaches core over IPC', async ({
  window,
  pageErrors,
}) => {
  await expect(window).toHaveURL('app://career-aid/index.html');
  await expect(window.getByRole('heading', { level: 1, name: 'career-aid' })).toBeVisible();
  // The version comes from system.info: preload, link and sender check work in the fused build.
  await expect(window.getByText(/^Version \d+\.\d+\.\d+/)).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('the page has no WCAG 2.2 AA violations (axe)', async ({ window }) => {
  await expect(window.getByRole('heading', { level: 1 })).toBeVisible();
  // Legacy mode runs axe inside the page: Electron can't open the helper page axe uses for
  // cross-origin frames, and the CSP allows no frames anyway.
  const results = await new AxeBuilder({ page: window })
    .setLegacyMode(true)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('the renderer has no Node and only the IPC link (security baseline)', async ({ window }) => {
  const globals = await window.evaluate(() => ({
    node: [typeof process, typeof require, typeof module],
    bridge: Object.keys(window).filter((key) => /trpc|electron|ipc/i.test(key)),
  }));
  expect(globals).toEqual({
    node: ['undefined', 'undefined', 'undefined'],
    bridge: ['electronTRPC'],
  });
});
