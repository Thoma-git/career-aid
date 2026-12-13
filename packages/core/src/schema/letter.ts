// Cover letters and messages: `letters/<id>/letter.yaml` (spec §5, §11).
import { z } from 'zod';

import { GeneratedBy, Id, ISODateTime, Lang, Readiness, Text } from './shared';

/** Spec §11. `form-answer` is listed apart because it carries its form question. */
export const LETTER_TYPES = [
  'cover-letter',
  'application-email',
  'recruiter-outreach',
  'follow-up',
  'thank-you',
  'scheduling-reply',
  'info-request',
  'offer-accept',
  'offer-decline',
  'withdraw',
  'negotiation',
  'reference-request',
  'form-answer',
] as const;
export const LetterType = z.enum(LETTER_TYPES).meta({ id: 'LetterType' });
export type LetterType = z.infer<typeof LetterType>;

const base = {
  id: Id,
  language: Lang,
  jobId: Id.optional(),
  applicationId: Id.optional(),
  cvVariantId: Id.optional(),
  recipient: z
    .strictObject({
      name: Text.optional(),
      organisation: Text.optional(),
      address: Text.optional(),
    })
    .optional(),
  subject: Text.optional(),
  /** Markdown. */
  body: z.string(),
  readiness: Readiness,
  review: z.strictObject({ notes: z.string(), approvedAt: ISODateTime.optional() }),
  generatedBy: GeneratedBy.optional(),
  createdAt: ISODateTime,
  updatedAt: ISODateTime,
};

export const Letter = z
  .discriminatedUnion('type', [
    z.strictObject({ ...base, type: LetterType.exclude(['form-answer']) }),
    z.strictObject({
      ...base,
      type: z.literal('form-answer'),
      /** The employer's form question and its character limit (decision 0015). */
      form: z.strictObject({ question: Text, charLimit: z.int().min(1).optional() }),
    }),
  ])
  .meta({
    title: 'career-aid letter',
    description:
      'letters/<id>/letter.yaml: a cover letter or message, meta and body (spec §5, §11).',
  });
export type Letter = z.infer<typeof Letter>;
