// The data-folder manifest `career-aid.json` (spec §4, decision 0027).
import { z } from 'zod';

import { Id, ISODateTime, Lang } from './shared';

/** Locale presets from spec §15. M1.12 gives them their defaults; de-CH is the default. */
export const LOCALE_PRESETS = ['de-CH', 'de-DE', 'de-AT', 'en-CH', 'en-international'] as const;
export const LocalePreset = z.enum(LOCALE_PRESETS).meta({ id: 'LocalePreset' });
export type LocalePreset = z.infer<typeof LocalePreset>;

// semver.org's recommended pattern.
const semver =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

export const Manifest = z
  .strictObject({
    app: z.literal('career-aid'),
    /** Version of the data format, independent of the app version. */
    schemaVersion: z.int().min(1),
    createdAt: ISODateTime,
    createdWithAppVersion: z.string().regex(semver, 'Expected a semantic version'),
    profileName: z.string().regex(/\S/, 'Expected a name'),
    defaultDocumentLanguage: Lang,
    locale: LocalePreset,
    /** The theme every new CV variant starts with (decision 0015). */
    defaultThemeId: Id,
  })
  .meta({
    title: 'career-aid data-folder manifest',
    description: 'career-aid.json at the root of a data folder (spec §4).',
  });
export type Manifest = z.infer<typeof Manifest>;
