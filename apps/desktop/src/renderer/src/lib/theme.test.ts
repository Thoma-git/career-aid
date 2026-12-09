import { describe, expect, it } from 'vitest';

import preparedScript from '../../public/theme-init.js?raw';
import { THEME_KEY, isDark, parseThemeChoice } from './theme';

describe('parseThemeChoice', () => {
  it.each(['light', 'dark', 'system'] as const)('keeps %s', (choice) => {
    expect(parseThemeChoice(choice)).toBe(choice);
  });

  it.each([null, '', 'Dark', 'blue'])('falls back to system for %j', (stored) => {
    expect(parseThemeChoice(stored)).toBe('system');
  });
});

describe('isDark', () => {
  it.each([
    ['light', false, false],
    ['light', true, false],
    ['dark', false, true],
    ['dark', true, true],
    ['system', false, false],
    ['system', true, true],
  ] as const)('%s with a dark OS %s → %s', (choice, systemDark, dark) => {
    expect(isDark(choice, systemDark)).toBe(dark);
  });
});

it('uses the same storage key as the pre-paint script', () => {
  expect(preparedScript).toContain(`'${THEME_KEY}'`);
});
