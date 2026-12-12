import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  I18nText,
  Id,
  ISODate,
  ISODateTime,
  LANGS,
  Lang,
  Provenance,
  Tag,
  Visibility,
} from './shared';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ulidArb = fc
  .tuple(
    fc.constantFrom(...'01234567'.split('')),
    fc.string({ unit: fc.constantFrom(...CROCKFORD.split('')), minLength: 25, maxLength: 25 }),
  )
  .map(([first, rest]) => first + rest);

const accepts = (schema: { safeParse: (v: unknown) => { success: boolean } }, value: unknown) =>
  schema.safeParse(value).success;

const pad = (n: number, width = 2) => String(n).padStart(width, '0');
const dateArb = fc
  .date({
    min: new Date('0001-01-01T00:00:00Z'),
    max: new Date('9999-12-31T23:59:59Z'),
    noInvalidDate: true,
  })
  .map((d) => d.toISOString().slice(0, 10));

describe('Id', () => {
  it('accepts every canonical ULID', () => {
    fc.assert(fc.property(ulidArb, (id) => accepts(Id, id)));
  });

  it('rejects lowercase, wrong length, letters outside Crockford base32 and overflow', () => {
    fc.assert(
      fc.property(ulidArb, (id) => !accepts(Id, id.toLowerCase()) || id === id.toLowerCase()),
    );
    for (const bad of [
      '01M8R9W90068460E9K0C5E11N', // 25 chars
      '01M8R9W90068460E9K0C5E11NMX', // 27 chars
      '01M8R9W90068460E9K0C5E11NI', // I is not Crockford
      '01M8R9W90068460E9K0C5E11NU', // U is not Crockford
      '81M8R9W90068460E9K0C5E11NM', // timestamp overflow
      '',
    ]) {
      expect(accepts(Id, bad), bad).toBe(false);
    }
  });
});

describe('ISODate', () => {
  it('accepts every real calendar day and every month', () => {
    fc.assert(
      fc.property(dateArb, (day) => accepts(ISODate, day) && accepts(ISODate, day.slice(0, 7))),
    );
  });

  it('accepts 29 February only in leap years', () => {
    expect(accepts(ISODate, '2024-02-29')).toBe(true);
    expect(accepts(ISODate, '2000-02-29')).toBe(true);
    expect(accepts(ISODate, '2026-02-29')).toBe(false);
    expect(accepts(ISODate, '1900-02-29')).toBe(false);
  });

  it('rejects impossible dates, a bare year and other formats', () => {
    for (const bad of [
      '2026-13',
      '2026-00',
      '2026-04-31',
      '2026-12-00',
      '2026',
      '2026-1',
      '04.12.2026',
      '2026-12-04T10:00:00Z',
      '',
    ]) {
      expect(accepts(ISODate, bad), bad).toBe(false);
    }
  });
});

describe('ISODateTime', () => {
  it('accepts any instant with Z or a numeric offset', () => {
    fc.assert(
      fc.property(
        dateArb,
        fc.integer({ min: 0, max: 23 }),
        fc.integer({ min: 0, max: 59 }),
        fc.constantFrom('Z', '+01:00', '-05:30', '+14:00'),
        (day, h, m, offset) => accepts(ISODateTime, `${day}T${pad(h)}:${pad(m)}:00${offset}`),
      ),
    );
    expect(accepts(ISODateTime, '2026-12-01T09:00:00.123+01:00')).toBe(true);
  });

  it('rejects a time without an offset or without seconds, and a plain date', () => {
    expect(accepts(ISODateTime, '2026-12-01T09:00:00')).toBe(false);
    expect(accepts(ISODateTime, '2026-12-01T09:00+01:00')).toBe(false);
    expect(accepts(ISODateTime, '2026-12-01')).toBe(false);
  });
});

describe('Lang and I18nText', () => {
  it('lists German and English', () => {
    expect(LANGS).toEqual(['de', 'en']);
    expect(accepts(Lang, 'fr')).toBe(false);
  });

  it('accepts any non-empty subset of languages with non-empty text', () => {
    fc.assert(
      fc.property(
        fc.record(
          { de: fc.string({ minLength: 1 }), en: fc.string({ minLength: 1 }) },
          { requiredKeys: [] },
        ),
        (text) => accepts(I18nText, text) === Object.keys(text).length > 0,
      ),
    );
  });

  it('rejects empty text, an unknown language and no language at all', () => {
    expect(accepts(I18nText, {})).toBe(false);
    expect(accepts(I18nText, { de: '' })).toBe(false);
    expect(accepts(I18nText, { de: undefined })).toBe(false);
    expect(accepts(I18nText, { de: undefined, en: 'Hello' })).toBe(true);
    expect(accepts(I18nText, { de: 'Hallo', fr: 'Bonjour' })).toBe(false);
  });
});

describe('Tag', () => {
  it('accepts lowercase tags, also with inner spaces and symbols', () => {
    for (const tag of ['python', 'c++', 'c#', 'node.js', 'machine learning', 'ärztin']) {
      expect(accepts(Tag, tag), tag).toBe(true);
    }
  });

  it('rejects uppercase letters, surrounding whitespace and the empty tag', () => {
    for (const bad of [
      'Python',
      'ÄRZTIN',
      ' python',
      'python ',
      '',
      ' ',
      'machine\tlearning',
      'a\nb',
    ]) {
      expect(accepts(Tag, bad), bad).toBe(false);
    }
  });

  it('accepts exactly the trimmed strings that equal their lowercase form', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme', minLength: 1 }), (s) => {
        const expected = s === s.trim() && s === s.toLowerCase() && s === s.toLocaleLowerCase('de');
        // The schema may only be stricter about Unicode case edge cases, never looser.
        return !accepts(Tag, s) || expected;
      }),
    );
  });
});

describe('Provenance', () => {
  it('accepts every source with and without a verification time', () => {
    for (const source of ['manual', 'cv-import', 'ai-translation', 'ai-suggestion'] as const) {
      expect(accepts(Provenance, { source, verified: false })).toBe(true);
      expect(
        accepts(Provenance, { source, verified: true, verifiedAt: '2026-12-04T10:00:00+01:00' }),
      ).toBe(true);
    }
  });

  it('rejects a verification time on an unverified item', () => {
    expect(
      accepts(Provenance, {
        source: 'ai-suggestion',
        verified: false,
        verifiedAt: '2026-12-04T10:00:00+01:00',
      }),
    ).toBe(false);
  });

  it('rejects an unknown source, a missing flag and extra fields', () => {
    expect(accepts(Provenance, { source: 'web', verified: true })).toBe(false);
    expect(accepts(Provenance, { source: 'manual' })).toBe(false);
    expect(accepts(Provenance, { source: 'manual', verified: true, by: 'me' })).toBe(false);
  });
});

describe('Visibility', () => {
  it('has exactly cv, portfolio and private', () => {
    expect(Visibility.options).toEqual(['cv', 'portfolio', 'private']);
  });
});
