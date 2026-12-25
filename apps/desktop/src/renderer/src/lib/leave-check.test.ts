import { expect, it } from 'vitest';

import { mayLeavePage, setLeaveCheck } from './leave-check';

it('asks the page that holds text, and nobody once it is gone', async () => {
  expect(await mayLeavePage()).toBe(true);
  const remove = setLeaveCheck(() => Promise.resolve(false));
  expect(await mayLeavePage()).toBe(false);
  // The next page took over before the old one went: its check stays.
  const removeNext = setLeaveCheck(() => Promise.resolve(false));
  remove();
  expect(await mayLeavePage()).toBe(false);
  removeNext();
  expect(await mayLeavePage()).toBe(true);
});
