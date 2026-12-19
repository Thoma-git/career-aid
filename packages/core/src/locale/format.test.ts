import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { formatDate, formatMoney, formatNumber, formatPercent, formatPlaceDate } from './format';
import { presetFor } from './presets';

const deCH = presetFor('de-CH').defaults;
const en = presetFor('en-international').defaults;

describe('formatDate', () => {
  it('writes a day in full', () => {
    expect(formatDate(deCH, '2026-12-04')).toBe('4. Dezember 2026');
    expect(formatDate(en, '2026-12-04')).toBe('4 December 2026');
  });

  it('writes a month without a day', () => {
    expect(formatDate(deCH, '2026-03')).toBe('März 2026');
    expect(formatDate(en, '2026-03')).toBe('March 2026');
  });

  it('keeps years below 100 as they are', () => {
    expect(formatDate(en, '0050-01-05')).toBe('5 January 50');
  });

  it('never shifts the day, whatever the time zone', () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date('0001-01-01'), max: new Date('2199-12-31'), noInvalidDate: true }),
        (d) => {
          const iso = d.toISOString().slice(0, 10);
          const day = String(Number(iso.slice(8, 10)));
          expect(formatDate(deCH, iso).startsWith(`${day}. `)).toBe(true);
        },
      ),
    );
  });

  it.each(['2026-13-01', '2026-02-30', '04.12.2026', '2026-12-04T10:00:00Z', ''])(
    'refuses %j',
    (bad) => {
      expect(() => formatDate(deCH, bad)).toThrow(RangeError);
    },
  );
});

describe('formatPlaceDate', () => {
  it('writes the place and date line of a letter', () => {
    expect(formatPlaceDate(deCH, 'Luzern', '2026-12-04')).toBe('Luzern, 4. Dezember 2026');
    expect(formatPlaceDate(en, 'London', '2026-12-04')).toBe('London, 4 December 2026');
  });
});

describe('formatNumber', () => {
  it("groups digits the locale's way", () => {
    expect(formatNumber(deCH, 1234567.5)).toBe(new Intl.NumberFormat('de-CH').format(1234567.5));
    expect(formatNumber(en, 1234567.5)).toBe('1,234,567.5');
  });
});

describe('formatMoney', () => {
  it('writes whole amounts without decimals', () => {
    expect(formatMoney(deCH, 95000)).toBe(
      new Intl.NumberFormat('de-CH', {
        style: 'currency',
        currency: 'CHF',
        maximumFractionDigits: 0,
      }).format(95000),
    );
    expect(formatMoney(en, 95000)).toBe('€95,000');
  });

  it('writes cents when there are any', () => {
    expect(formatMoney(en, 42.5)).toBe('€42.50');
  });

  it("uses the amount's own currency when given", () => {
    expect(formatMoney(en, 95000, 'CHF')).toBe(
      new Intl.NumberFormat('en-GB', {
        style: 'currency',
        currency: 'CHF',
        maximumFractionDigits: 0,
      }).format(95000),
    );
  });
});

describe('formatPercent', () => {
  it('writes a workload of 0–100', () => {
    expect(formatPercent(deCH, 80)).toBe('80%');
    expect(formatPercent(en, 62.5)).toBe('62.5%');
  });
});
