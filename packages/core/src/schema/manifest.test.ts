import { describe, expect, it } from 'vitest';

import { LOCALE_PRESETS, Manifest } from './manifest';

const valid = {
  app: 'career-aid',
  schemaVersion: 1,
  createdAt: '2026-12-01T09:00:00+01:00',
  createdWithAppVersion: '0.2.0',
  profileName: 'Jane Doe',
  defaultDocumentLanguage: 'de',
  locale: 'de-CH',
  defaultThemeId: '01M8R9W90068460E9K0C5E11NM',
};

describe('Manifest', () => {
  it('accepts a complete manifest', () => {
    expect(Manifest.parse(valid)).toEqual(valid);
  });

  it('accepts every locale preset from spec §15', () => {
    expect(LOCALE_PRESETS).toEqual(['de-CH', 'de-DE', 'de-AT', 'en-CH', 'en-international']);
    for (const locale of LOCALE_PRESETS) {
      expect(Manifest.safeParse({ ...valid, locale }).success, locale).toBe(true);
    }
  });

  it('takes version history on or off, missing meaning off (decision 0033)', () => {
    expect(Manifest.parse({ ...valid, versionHistory: true }).versionHistory).toBe(true);
    expect(Manifest.parse(valid).versionHistory).toBeUndefined();
    expect(Manifest.safeParse({ ...valid, versionHistory: 'yes' }).success).toBe(false);
  });

  it('accepts pre-release and build versions of the app', () => {
    for (const v of ['0.2.0-rc.1', '1.0.0+build.5', '10.20.30']) {
      expect(Manifest.safeParse({ ...valid, createdWithAppVersion: v }).success, v).toBe(true);
    }
  });

  it.each([
    ['another app', { app: 'other-app' }],
    ['schemaVersion 0', { schemaVersion: 0 }],
    ['fractional schemaVersion', { schemaVersion: 1.5 }],
    ['schemaVersion as text', { schemaVersion: '1' }],
    ['createdAt without offset', { createdAt: '2026-12-01T09:00:00' }],
    ['app version not semver', { createdWithAppVersion: 'v0.2' }],
    ['empty profile name', { profileName: '' }],
    ['blank profile name', { profileName: '   ' }],
    ['unknown document language', { defaultDocumentLanguage: 'fr' }],
    ['unknown locale', { locale: 'fr-FR' }],
    ['theme id not a ULID', { defaultThemeId: 'classic' }],
    ['an unknown field', { extra: true }],
  ])('rejects %s', (_label, change) => {
    expect(Manifest.safeParse({ ...valid, ...change }).success).toBe(false);
  });

  it('rejects a manifest with a required field missing', () => {
    for (const key of Object.keys(valid)) {
      const rest = Object.fromEntries(Object.entries(valid).filter(([k]) => k !== key));
      expect(Manifest.safeParse(rest).success, key).toBe(false);
    }
  });
});
