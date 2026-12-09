import { expect, it } from 'vitest';

import themeNames from '../styles/theme-names.json';
import { RADII, TYPE_SCALE } from './kitchen-sink';

it('shows every type style and radius the theme defines', () => {
  expect(TYPE_SCALE).toEqual(themeNames.textStyles.map((name) => `text-${name}`));
  expect(RADII).toEqual(themeNames.radii.map((name) => `rounded-${name}`));
});
