import { describe, expect, it } from 'vitest';

import { pickLanguage } from './language';

describe('pickLanguage', () => {
  it.each(['de', 'en'] as const)('keeps a stored %s', (stored) => {
    expect(pickLanguage(stored, ['fr-CH'])).toBe(stored);
  });

  it.each([
    [['de-CH', 'en-US'], 'de'],
    [['de'], 'de'],
    [['DE-at'], 'de'],
    [['en-GB', 'de-CH'], 'en'],
    [['fr-CH', 'de-CH'], 'en'],
    [[], 'en'],
  ] as const)('with nothing stored, follows the OS language %j → %s', (system, expected) => {
    expect(pickLanguage(null, system)).toBe(expected);
  });

  it.each(['', 'fr', 'German', 'de-CH'])('ignores a stored %j and follows the OS', (stored) => {
    expect(pickLanguage(stored, ['de-CH'])).toBe('de');
  });
});
