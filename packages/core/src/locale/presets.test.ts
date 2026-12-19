import { describe, expect, it } from 'vitest';

import { SAMPLE_MANIFEST_FIELDS } from '../repository/testing/manifest-fields';
import { LOCALE_PRESETS, Manifest } from '../schema/manifest';
import { Currency, Lang } from '../schema/shared';
import { DEFAULT_LOCALE, FINISHED_PRESETS, presetFor, presetOf } from './presets';

describe('presetFor', () => {
  it('defaults to de-CH', () => {
    expect(DEFAULT_LOCALE).toBe('de-CH');
  });

  it('gives de-CH its spec §15 defaults', () => {
    const { defaults, fallback } = presetFor('de-CH');
    expect(fallback).toBe(false);
    expect(defaults).toMatchObject({
      id: 'de-CH',
      intlLocale: 'de-CH',
      documentLanguage: 'de',
      swissSpelling: true,
      currency: 'CHF',
      workloadInPercent: true,
      thirteenthSalaryCommon: true,
      cv: { photo: true, personalDetails: [], maxPages: 2 },
      letter: { format: 'swiss', closing: { de: 'Freundliche Grüsse' } },
      referenceLettersExpected: true,
      singlePdfDossier: true,
      region: 'CH',
    });
  });

  it('gives en-international its spec §15 defaults', () => {
    const { defaults, fallback } = presetFor('en-international');
    expect(fallback).toBe(false);
    expect(defaults).toMatchObject({
      id: 'en-international',
      intlLocale: 'en-GB',
      documentLanguage: 'en',
      swissSpelling: false,
      currency: 'EUR',
      cv: { photo: false, personalDetails: [], maxPages: 1 },
      letter: { format: 'plain', closing: { en: 'Kind regards' } },
      referenceLettersExpected: false,
      region: null,
    });
  });

  it.each([
    ['de-DE', 'de-CH'],
    ['de-AT', 'de-CH'],
    ['en-CH', 'en-international'],
  ] as const)('falls back from %s to %s until M8.3', (requested, used) => {
    const resolved = presetFor(requested);
    expect(resolved).toMatchObject({ requested, fallback: true });
    expect(resolved.defaults.id).toBe(used);
  });

  it.each(LOCALE_PRESETS)('gives %s a closing line in every language', (locale) => {
    const { defaults } = presetFor(locale);
    for (const lang of Lang.options) expect(defaults.letter.closing[lang]).toMatch(/\S/);
  });

  it('writes no "ß" in presets with Swiss spelling', () => {
    for (const defaults of Object.values(FINISHED_PRESETS)) {
      if (defaults.swissSpelling) expect(JSON.stringify(defaults)).not.toContain('ß');
    }
  });

  it('uses valid currency codes and Intl locales', () => {
    for (const defaults of Object.values(FINISHED_PRESETS)) {
      expect(Currency.safeParse(defaults.currency).success).toBe(true);
      expect(Intl.DateTimeFormat.supportedLocalesOf(defaults.intlLocale)).toEqual([
        defaults.intlLocale,
      ]);
    }
  });

  it('hands out frozen defaults', () => {
    const { defaults } = presetFor('de-CH');
    expect(Object.isFrozen(defaults)).toBe(true);
    expect(Object.isFrozen(defaults.cv.personalDetails)).toBe(true);
    expect(Object.isFrozen(defaults.letter.closing)).toBe(true);
  });
});

describe('presetOf', () => {
  it("picks the preset from the manifest's locale", () => {
    const manifest = Manifest.parse({
      app: 'career-aid',
      schemaVersion: 1,
      createdAt: '2026-12-19T10:00:00Z',
      ...SAMPLE_MANIFEST_FIELDS,
      locale: 'en-international',
    });
    expect(presetOf(manifest).defaults.id).toBe('en-international');
  });
});
