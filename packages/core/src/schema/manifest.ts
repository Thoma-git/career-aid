// The data-folder manifest `career-aid.json` (spec §4, decision 0027).
import { z } from 'zod';

import { Id, ISODateTime, Lang, Text } from './shared';

/** Locale presets from spec §15. M1.12 gives them their defaults; de-CH is the default. */
export const LOCALE_PRESETS = ['de-CH', 'de-DE', 'de-AT', 'en-CH', 'en-international'] as const;
export const LocalePreset = z.enum(LOCALE_PRESETS).meta({ id: 'LocalePreset' });
export type LocalePreset = z.infer<typeof LocalePreset>;

// semver.org's recommended pattern.
const semver =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

/** The data format this app writes. Migrations (M1.7) bring older folders up to it. */
export const SCHEMA_VERSION = 1;

export const Manifest = z
  .strictObject({
    app: z.literal('career-aid'),
    /** Version of the data format, independent of the app version. */
    schemaVersion: z.int().min(1),
    createdAt: ISODateTime,
    createdWithAppVersion: z.string().regex(semver, 'Expected a semantic version'),
    profileName: Text,
    defaultDocumentLanguage: Lang,
    locale: LocalePreset,
    /** The theme every new CV variant starts with (decision 0015). */
    defaultThemeId: Id,
    /**
     * Version history (git) is on for this folder (decision 0033). Missing means off; turning it
     * off keeps `.git/`.
     */
    versionHistory: z.boolean().optional(),
  })
  .meta({
    title: 'career-aid data-folder manifest',
    description: 'career-aid.json at the root of a data folder (spec §4).',
  });
export type Manifest = z.infer<typeof Manifest>;
