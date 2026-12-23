import { expect, it, vi } from 'vitest';

import themeNames from '../styles/theme-names.json';

// The sidebar it shows reads the session's state through tRPC, which only the app's preload provides.
vi.mock('@/trpc', () => ({ trpc: {} }));

const { RADII, TYPE_SCALE } = await import('./kitchen-sink');

it('shows every type style and radius the theme defines', () => {
  expect(TYPE_SCALE).toEqual(themeNames.textStyles.map((name) => `text-${name}`));
  expect(RADII).toEqual(themeNames.radii.map((name) => `rounded-${name}`));
});
