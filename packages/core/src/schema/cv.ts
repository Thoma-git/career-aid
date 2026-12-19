// CV variants and themes: `cv/variants/<id>/variant.yaml`, `cv/themes/<id>.yaml` (spec §5, §10).
import { z } from 'zod';

import { GeneratedBy, I18nText, Id, ISODateTime, Lang, Readiness, Text } from './shared';

export const CV_SECTION_KINDS = [
  'summary',
  'experience',
  'education',
  'projects',
  'skills',
  'languages',
  'certificates',
  'awards',
  'volunteering',
  'publications',
  'references',
  'interests',
  'links',
] as const;
export const CvSectionKind = z.enum(CV_SECTION_KINDS).meta({ id: 'CvSectionKind' });
export type CvSectionKind = z.infer<typeof CvSectionKind>;

export const CvVariant = z
  .strictObject({
    id: Id,
    name: Text,
    language: Lang,
    themeId: Id,
    derivedFrom: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('master') }),
      z.strictObject({ kind: z.literal('variant'), id: Id }),
    ]),
    forJobId: Id.optional(),
    sections: z.array(
      z.strictObject({
        kind: CvSectionKind,
        /** Overrides the default heading. */
        title: I18nText.optional(),
        items: z.array(
          z.strictObject({
            /** A master-profile item. */
            itemId: Id,
            /** Which of its bullets, in order; absent means all. */
            bulletIds: z.array(Id).optional(),
            override: z
              .strictObject({
                text: Text.optional(),
                /** New wording for single bullets, by bullet id (a list, so files stay closed objects). */
                bullets: z.array(z.strictObject({ bulletId: Id, text: Text })).optional(),
              })
              .optional(),
          }),
        ),
      }),
    ),
    headlineId: Id.optional(),
    summaryId: Id.optional(),
    readiness: Readiness,
    review: z.strictObject({
      /** Section kinds the user has read in review mode. */
      sectionsRead: z.array(CvSectionKind),
      notes: z.string(),
      lastReviewedAt: ISODateTime.optional(),
      approvedAt: ISODateTime.optional(),
      profileHashAtApproval: Text.optional(),
      changedSinceApproval: z.boolean(),
    }),
    generatedBy: GeneratedBy.extend({
      jobId: Id.optional(),
      rationale: z.array(z.strictObject({ change: Text, why: Text })),
    }).optional(),
    createdAt: ISODateTime,
    updatedAt: ISODateTime,
  })
  .meta({
    title: 'career-aid CV variant',
    description:
      'cv/variants/<id>/variant.yaml: one CV built from the master profile (spec §5, §10).',
  });
export type CvVariant = z.infer<typeof CvVariant>;

/**
 * The id kept for the built-in default theme M3 ships: a new data folder's `defaultThemeId`
 * (decision 0041). The Jane Doe manifest uses it too.
 */
export const DEFAULT_THEME_ID = '01M8R9W90068460E9K0C5E11NM';

export const Theme = z
  .strictObject({
    id: Id,
    name: Text,
    /** A built-in template, or the name of a user template in cv/templates/ (without .typ). */
    template: z.union([
      z.enum(['classic', 'sidebar', 'compact']),
      z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'Expected a template file name without .typ'),
    ]),
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Expected a colour such as #4F5BD5'),
    font: Text,
    baseSizePt: z.number().min(6).max(20),
    marginsMm: z.number().min(0).max(50),
    photo: z.boolean(),
    personalDetails: z.array(z.enum(['birthDate', 'nationality', 'workPermit', 'address'])),
    /** A pattern for the locale's date formatter, e.g. "MM.yyyy". */
    dateFormat: Text,
    sectionOrder: z.array(CvSectionKind),
    maxPages: z.literal([1, 2, 3]),
  })
  .meta({
    title: 'career-aid CV theme',
    description: 'cv/themes/<id>.yaml: template, colour, type and layout of a CV (spec §5, §10).',
  });
export type Theme = z.infer<typeof Theme>;
