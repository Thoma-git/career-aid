// Intl formatting by locale preset (spec §15 "Languages"). Pure: the same output on every OS
// and in every time zone, because dates are calendar dates formatted in UTC.
import type { Currency } from '../schema/shared';
import type { LocaleDefaults } from './presets';

type Locale = Pick<LocaleDefaults, 'intlLocale'>;
type MoneyLocale = Pick<LocaleDefaults, 'intlLocale' | 'currency'>;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH = /^(\d{4})-(\d{2})$/;

/** A calendar date as a UTC instant, or a RangeError for anything that isn't a real ISODate. */
const parseIsoDate = (date: string): { at: Date; hasDay: boolean } => {
  const day = ISO_DAY.exec(date);
  const month = day ? null : ISO_MONTH.exec(date);
  const parts = day ?? month;
  if (parts) {
    const [y, m, d] = [Number(parts[1]), Number(parts[2]), Number(parts[3] ?? '1')];
    // setUTCFullYear, not Date.UTC, which reads years 0–99 as 1900–1999.
    const at = new Date(0);
    at.setUTCFullYear(y, m - 1, d);
    // 2026-02-30 rolls over to March: a round trip catches it.
    if (at.getUTCFullYear() === y && at.getUTCMonth() === m - 1 && at.getUTCDate() === d) {
      return { at, hasDay: day !== null };
    }
  }
  throw new RangeError(`Not a date (YYYY-MM-DD or YYYY-MM): ${JSON.stringify(date)}`);
};

/** "4. Dezember 2026" (de-CH), "4 December 2026" (en-GB); a month alone: "Dezember 2026". */
export const formatDate = (locale: Locale, date: string): string => {
  const { at, hasDay } = parseIsoDate(date);
  return new Intl.DateTimeFormat(locale.intlLocale, {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'long',
    ...(hasDay ? { day: 'numeric' } : {}),
  }).format(at);
};

/** The place and date line of a letter: "Luzern, 4. Dezember 2026". */
export const formatPlaceDate = (locale: Locale, place: string, date: string): string =>
  `${place}, ${formatDate(locale, date)}`;

export const formatNumber = (locale: Locale, value: number): string =>
  new Intl.NumberFormat(locale.intlLocale).format(value);

/** An amount in the preset's currency, or `currency` if given; cents only when there are any. */
export const formatMoney = (locale: MoneyLocale, amount: number, currency?: Currency): string => {
  const digits = Number.isInteger(amount) ? 0 : 2;
  return new Intl.NumberFormat(locale.intlLocale, {
    style: 'currency',
    currency: currency ?? locale.currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
};

/** A share of 0–100, such as a workload: "80%". */
export const formatPercent = (locale: Locale, value: number): string =>
  new Intl.NumberFormat(locale.intlLocale, { style: 'unit', unit: 'percent' }).format(value);
