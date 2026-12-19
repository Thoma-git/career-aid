// Locale presets (spec §15, decision 0040): the defaults a data folder's `locale` sets. Presets
// only set defaults; themes and letters keep every option editable.
import type { Theme } from '../schema/cv';
import type { LocalePreset, Manifest } from '../schema/manifest';
import type { Currency, Lang } from '../schema/shared';

type PersonalDetail = Theme['personalDetails'][number];

/** What a locale preset sets. Each later step reads the parts it needs. */
export interface LocaleDefaults {
  /** The preset these defaults belong to. */
  readonly id: LocalePreset;
  /** The BCP 47 locale `Intl` formats dates, numbers and money with. */
  readonly intlLocale: string;
  /** The language new documents start in. */
  readonly documentLanguage: Lang;
  /** Swiss orthography: "ss", never "ß", in generated German text. */
  readonly swissSpelling: boolean;
  /** The currency new amounts start with. */
  readonly currency: Currency;
  /** Workload as a share of full time (Pensum), not hours. */
  readonly workloadInPercent: boolean;
  /** A 13th monthly salary is common, so salary estimates ask about it. */
  readonly thirteenthSalaryCommon: boolean;
  /** What a new CV theme starts with. */
  readonly cv: {
    readonly photo: boolean;
    readonly personalDetails: readonly PersonalDetail[];
    readonly maxPages: Theme['maxPages'];
  };
  readonly letter: {
    /** `swiss`: the de-CH layout of spec §11. `plain`: sender, date, recipient, no extras. */
    readonly format: 'swiss' | 'plain';
    /** The closing line, per document language. */
    readonly closing: Readonly<Record<Lang, string>>;
  };
  /** Arbeitszeugnisse are expected in an application. */
  readonly referenceLettersExpected: boolean;
  /** The dossier is sent as one PDF. */
  readonly singlePdfDossier: boolean;
  /** ISO 3166 country for region-dependent labels (Gemini's free tier); null: show the stricter. */
  readonly region: string | null;
}

/** The presets with their own defaults. M8.3 adds de-DE, de-AT and en-CH. */
type FinishedPreset = 'de-CH' | 'en-international';

export const DEFAULT_LOCALE: LocalePreset = 'de-CH';

const deepFreeze = <T extends object>(value: T): T => {
  for (const child of Object.values(value)) {
    if (typeof child === 'object' && child !== null) deepFreeze(child);
  }
  return Object.freeze(value);
};

export const FINISHED_PRESETS: Readonly<Record<FinishedPreset, LocaleDefaults>> = deepFreeze({
  'de-CH': {
    id: 'de-CH',
    intlLocale: 'de-CH',
    documentLanguage: 'de',
    swissSpelling: true,
    currency: 'CHF',
    workloadInPercent: true,
    thirteenthSalaryCommon: true,
    cv: { photo: true, personalDetails: [], maxPages: 2 },
    letter: { format: 'swiss', closing: { de: 'Freundliche Grüsse', en: 'Kind regards' } },
    referenceLettersExpected: true,
    singlePdfDossier: true,
    region: 'CH',
  },
  'en-international': {
    id: 'en-international',
    intlLocale: 'en-GB',
    documentLanguage: 'en',
    swissSpelling: false,
    currency: 'EUR',
    workloadInPercent: false,
    thirteenthSalaryCommon: false,
    cv: { photo: false, personalDetails: [], maxPages: 1 },
    letter: { format: 'plain', closing: { de: 'Mit freundlichen Grüßen', en: 'Kind regards' } },
    referenceLettersExpected: false,
    singlePdfDossier: true,
    region: null,
  },
});

/** Where a preset without its own defaults borrows them until M8.3: the nearest by language. */
const FALLBACK: Readonly<Record<Exclude<LocalePreset, FinishedPreset>, FinishedPreset>> = {
  'de-DE': 'de-CH',
  'de-AT': 'de-CH',
  'en-CH': 'en-international',
};

export interface ResolvedPreset {
  /** The locale the folder asked for. */
  readonly requested: LocalePreset;
  readonly defaults: LocaleDefaults;
  /** The requested preset has no defaults of its own yet; `defaults` are the nearest one's. */
  readonly fallback: boolean;
}

const isFinished = (locale: LocalePreset): locale is FinishedPreset =>
  Object.hasOwn(FINISHED_PRESETS, locale);

export const presetFor = (locale: LocalePreset): ResolvedPreset =>
  isFinished(locale)
    ? { requested: locale, defaults: FINISHED_PRESETS[locale], fallback: false }
    : { requested: locale, defaults: FINISHED_PRESETS[FALLBACK[locale]], fallback: true };

/** The preset a data folder's manifest picks. */
export const presetOf = (manifest: Pick<Manifest, 'locale'>): ResolvedPreset =>
  presetFor(manifest.locale);
