// TEMPORARY diagnostic for M0.14a; removed before review.
import { expect, goTo, test } from './fixtures';

test('probe: theme emulation on a cold launch', async ({ app, page }) => {
  await app.evaluate(({ nativeTheme }) => {
    const g = globalThis as unknown as { __nt: unknown[] };
    g.__nt = [[performance.now(), 'start', nativeTheme.shouldUseDarkColors]];
    nativeTheme.on('updated', () =>
      g.__nt.push([performance.now(), 'updated', nativeTheme.shouldUseDarkColors]),
    );
  });
  await page.evaluate(() => {
    const w = window as unknown as { __ev: unknown[] };
    w.__ev = [];
    const q = matchMedia('(prefers-color-scheme: dark)');
    w.__ev.push([performance.now(), 'start', q.matches]);
    q.addEventListener('change', (e) => w.__ev.push([performance.now(), 'change', e.matches]));
    const r = window as unknown as { __raf: number[] };
    r.__raf = [];
    const tick = () => {
      r.__raf.push(Math.round(performance.now()));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await goTo(page, '/settings/appearance');
  await page.emulateMedia({ colorScheme: 'dark' });
  const t0 = await page.evaluate(() => performance.now());
  const samples: unknown[] = [];
  for (let i = 0; i < 16; i++) {
    samples.push(
      await page.evaluate(() => [
        Math.round(performance.now()),
        matchMedia('(prefers-color-scheme: dark)').matches,
        document.documentElement.classList.contains('dark'),
      ]),
    );
    await page.waitForTimeout(500);
  }
  const ev = await page.evaluate(() => (window as unknown as { __ev: unknown[] }).__ev);
  const nt = await app.evaluate(() => (globalThis as unknown as { __nt: unknown[] }).__nt);
  const raf = await page.evaluate(() => {
    const a = (window as unknown as { __raf: number[] }).__raf;
    return { n: a.length, first: a.slice(0, 5), last: a.at(-1) };
  });
  const vis = await page.evaluate(() => [document.visibilityState, document.hasFocus()]);
  console.log('PROBE', JSON.stringify({ t0: Math.round(t0), samples, ev, nt, raf, vis }));
  expect(samples.at(-1)).toEqual([expect.any(Number), true, true]);
});
