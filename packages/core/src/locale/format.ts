// Intl formatting by locale preset (spec §15 "Languages"). Pure: the same output on every OS
// and in every time zone, because dates are calendar dates formatted in UTC.
import { type Currency, ISODate } from '../schema/shared';
import type { LocaleDefaults } from './presets';

type Locale = Pick<LocaleDefaults, 'intlLocale'>;
type MoneyLocale = Pick<LocaleDefaults, 'intlLocale' | 'currency'>;

// Formatters cost far more to build than to use; the keys are few (presets × options).
const dateFormats = new Map<string, Intl.DateTimeFormat>();
const numberFormats = new Map<string, Intl.NumberFormat>();

const dateFormat = (locale: string, hasDay: boolean): Intl.DateTimeFormat => {
  const key = `${locale}|${String(hasDay)}`;
  let format = dateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      year: 'numeric',
      month: 'long',
      ...(hasDay ? { day: 'numeric' } : {}),
    });
    dateFormats.set(key, format);
  }
  return format;
};

const numberFormat = (
  locale: string,
  key: string,
  options: Intl.NumberFormatOptions,
): Intl.NumberFormat => {
  const fullKey = `${locale}|${key}`;
  let format = numberFormats.get(fullKey);
  if (!format) {
    format = new Intl.NumberFormat(locale, options);
    numberFormats.set(fullKey, format);
  }
  return format;
};

/** "4. Dezember 2026" (de-CH), "4 December 2026" (en-GB); a month alone: "Dezember 2026". */
export const formatDate = (locale: Locale, date: ISODate): string => {
  if (!ISODate.safeParse(date).success) {
    throw new RangeError(`Not a date (YYYY-MM-DD or YYYY-MM): ${JSON.stringify(date)}`);
  }
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  // setUTCFullYear, not Date.UTC, which reads years 0–99 as 1900–1999.
  const at = new Date(0);
  at.setUTCFullYear(y, m - 1, d);
  return dateFormat(locale.intlLocale, date.length > 7).format(at);
};

/** The place and date line of a letter: "Luzern, 4. Dezember 2026". */
export const formatPlaceDate = (locale: Locale, place: string, date: ISODate): string =>
  `${place}, ${formatDate(locale, date)}`;

export const formatNumber = (locale: Locale, value: number): string =>
  numberFormat(locale.intlLocale, 'number', {}).format(value);

/** An amount in the preset's currency, or `currency` if given; cents only when there are any. */
export const formatMoney = (locale: MoneyLocale, amount: number, currency?: Currency): string => {
  const code = currency ?? locale.currency;
  const digits = Number.isInteger(amount) ? 0 : 2;
  return numberFormat(locale.intlLocale, `money|${code}|${String(digits)}`, {
    style: 'currency',
    currency: code,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
};

/** A share of 0–100, such as a workload: "80%". */
export const formatPercent = (locale: Locale, value: number): string =>
  numberFormat(locale.intlLocale, 'percent', { style: 'unit', unit: 'percent' }).format(value);
