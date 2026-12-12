// Shared types of the data model (spec §5, decision 0027). Every data-file schema builds on these.
import { z } from 'zod';

/** A ULID in its canonical form: 26 characters of uppercase Crockford base32. */
export const Id = z
  .string()
  .regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/, 'Expected an uppercase ULID')
  .meta({ id: 'Id', description: 'ULID in canonical uppercase Crockford base32.' });
export type Id = z.infer<typeof Id>;

const isoMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM');

/** A calendar day ("2026-12-04") or, where only the month is known, a month ("2026-12"). */
export const ISODate = z
  .union([z.iso.date(), isoMonth])
  .meta({ id: 'ISODate', description: 'A day (YYYY-MM-DD) or a month (YYYY-MM).' });
export type ISODate = z.infer<typeof ISODate>;

/** A date and time to the second (or finer) with an offset ("Z" or "+01:00"). */
export const ISODateTime = z.iso
  .datetime({ offset: true })
  .meta({ id: 'ISODateTime', description: 'ISO 8601 date and time with Z or a numeric offset.' });
export type ISODateTime = z.infer<typeof ISODateTime>;

/** Document and profile-text languages. Adding one here adds it to every I18nText. */
export const LANGS = ['de', 'en'] as const;
export const Lang = z.enum(LANGS).meta({ id: 'Lang' });
export type Lang = z.infer<typeof Lang>;

/** Text in one or more languages. An empty string is not a translation: leave the key out. */
export const I18nText = z
  .strictObject(
    Object.fromEntries(LANGS.map((lang) => [lang, z.string().min(1).optional()])) as Record<
      Lang,
      z.ZodOptional<z.ZodString>
    >,
  )
  .refine(
    (text) => Object.values(text).some((value) => value !== undefined),
    'Set the text in at least one language',
  )
  .meta({ id: 'I18nText', minProperties: 1, description: 'Text in at least one language.' });
export type I18nText = z.infer<typeof I18nText>;

/** A lowercase label such as "python" or "machine learning": inner spaces only, no other whitespace. */
export const Tag = z
  .string()
  .regex(
    /^[^\s\p{Uppercase}\p{Lt}](?:(?:[^\s\p{Uppercase}\p{Lt}]| )*[^\s\p{Uppercase}\p{Lt}])?$/u,
    'Expected a lowercase tag; only single-line text with inner spaces',
  )
  .meta({ id: 'Tag', description: 'Lowercase label; spaces only inside, no other whitespace.' });
export type Tag = z.infer<typeof Tag>;

/**
 * Where an item came from and whether the user confirmed it. Unverified items never feed generation,
 * so an unverified item carries no verification time.
 */
export const Provenance = z
  .strictObject({
    source: z.enum(['manual', 'cv-import', 'ai-translation', 'ai-suggestion']),
    verified: z.boolean(),
    verifiedAt: ISODateTime.optional(),
  })
  .refine((p) => p.verified || p.verifiedAt === undefined, {
    message: 'An unverified item has no verification time',
    path: ['verifiedAt'],
  })
  .meta({
    id: 'Provenance',
    if: { properties: { verified: { const: false } } },
    then: { not: { required: ['verifiedAt'] } },
  });
export type Provenance = z.infer<typeof Provenance>;

/** Where an item may appear. */
export const Visibility = z.enum(['cv', 'portfolio', 'private']).meta({ id: 'Visibility' });
export type Visibility = z.infer<typeof Visibility>;
