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
    (text) => LANGS.some((lang) => text[lang] !== undefined),
    'Set the text in at least one language',
  )
  .meta({ id: 'I18nText', minProperties: 1, description: 'Text in at least one language.' });
export type I18nText = z.infer<typeof I18nText>;

/** A lowercase label such as "python" or "machine learning": inner spaces only, no other whitespace. */
export const Tag = z
  .string()
  .regex(
    /^(?! )(?!.* $)(?:[^\s\p{Uppercase}\p{Lt}]| )+$/u,
    'Expected a lowercase tag; only single-line text with inner spaces',
  )
  .meta({ id: 'Tag', description: 'Lowercase label; spaces only inside, no other whitespace.' });
export type Tag = z.infer<typeof Tag>;

/**
 * Where an item came from and whether the user confirmed it. Unverified items never feed generation,
 * so an unverified item carries no verification time.
 */
const provenanceSource = z.enum(['manual', 'cv-import', 'ai-translation', 'ai-suggestion']);
export const Provenance = z
  .discriminatedUnion('verified', [
    z.strictObject({ source: provenanceSource, verified: z.literal(false) }),
    z.strictObject({
      source: provenanceSource,
      verified: z.literal(true),
      verifiedAt: ISODateTime.optional(),
    }),
  ])
  .meta({ id: 'Provenance' });
export type Provenance = z.infer<typeof Provenance>;

/** Where an item may appear. */
export const Visibility = z.enum(['cv', 'portfolio', 'private']).meta({ id: 'Visibility' });
export type Visibility = z.infer<typeof Visibility>;

// Building blocks of the data-file schemas (M1.2, decision 0028).

/** Text that is more than whitespace: names, titles, labels. */
export const Text = z
  .string()
  .regex(/\S/, 'Expected text')
  .meta({ id: 'Text', description: 'Text with at least one non-space character.' });
export type Text = z.infer<typeof Text>;

/** An absolute http:// or https:// address. Other schemes (javascript:, file:) are refused. */
export const HttpUrl = z
  .httpUrl()
  .meta({ id: 'HttpUrl', pattern: '^https?://', description: 'Absolute http(s) URL.' });
export type HttpUrl = z.infer<typeof HttpUrl>;

/** An email address, checked loosely so a hand-typed address isn't quarantined for a quirk. */
export const Email = z
  .string()
  .regex(/^[^\s@]+@[^\s@]+$/, 'Expected an email address')
  .meta({ id: 'Email', description: 'Text, one @, text; no whitespace.' });
export type Email = z.infer<typeof Email>;

/** A SHA-256 digest in lowercase hex. */
export const Sha256 = z
  .string()
  .regex(/^[0-9a-f]{64}$/, 'Expected a lowercase SHA-256 hex digest')
  .meta({ id: 'Sha256' });
export type Sha256 = z.infer<typeof Sha256>;

/**
 * A path inside the data folder, relative to the file's own folder or the folder root as the field
 * says: forward slashes, no leading slash, no "." or ".." segment, no backslash or colon.
 */
export const RelativePath = z
  .string()
  .regex(
    /^(?!.*(?:^|\/)\.{1,2}(?:\/|$))[^/\\:\0]+(?:\/[^/\\:\0]+)*$/,
    'Expected a relative path inside the data folder',
  )
  .meta({ id: 'RelativePath', description: 'Relative path with forward slashes; no . or ..' });
export type RelativePath = z.infer<typeof RelativePath>;

/** An ISO 4217 currency code such as "CHF". */
export const Currency = z
  .string()
  .regex(/^[A-Z]{3}$/, 'Expected a three-letter currency code')
  .meta({ id: 'Currency' });
export type Currency = z.infer<typeof Currency>;

/** A share of full time, 0–100. */
export const Percent = z.number().min(0).max(100).meta({ id: 'Percent' });

/** An amount of money; never negative. */
export const Amount = z.number().min(0).meta({ id: 'Amount' });

/** The time unit a salary or rate is paid per. */
export const PayPeriod = z.enum(['year', 'month', 'hour']).meta({ id: 'PayPeriod' });
export type PayPeriod = z.infer<typeof PayPeriod>;

/** Any BCP 47-style language tag ("de", "fr", "pt-BR"), for languages outside LANGS. */
export const LanguageTag = z
  .string()
  .regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/, 'Expected a language tag such as "de" or "fr"')
  .meta({ id: 'LanguageTag' });

/** How ready a generated CV variant or letter is for sending (spec §10). */
export const Readiness = z.enum(['generated', 'needs-work', 'thumbs-up']).meta({ id: 'Readiness' });
export type Readiness = z.infer<typeof Readiness>;

/** The skill, its version and the model that produced a generated record. */
export const GeneratedBy = z
  .strictObject({ skill: Text, skillVersion: Text, model: Text })
  .meta({ id: 'GeneratedBy' });
