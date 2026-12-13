// A job posting: `jobs/<id>/job.yaml` (spec §5, §7, §8).
import { z } from 'zod';

import {
  Amount,
  Currency,
  Email,
  HttpUrl,
  Id,
  inOrder,
  ISODate,
  ISODateTime,
  Lang,
  LanguageTag,
  PayPeriod,
  Percent,
  Text,
} from './shared';

/** Why the user dismissed a job (spec §8). The order is the keyboard order, 1–9 first. */
export const DISMISS_REASONS = [
  'workload',
  'commute-location',
  'seniority',
  'tech-stack',
  'domain',
  'company',
  'salary',
  'language',
  'applied-elsewhere',
  'expired',
  'duplicate',
  'other',
] as const;
export const DismissReason = z.enum(DISMISS_REASONS).meta({ id: 'DismissReason' });
export type DismissReason = z.infer<typeof DismissReason>;

export const JobState = z
  .enum(['new', 'seen', 'saved', 'dismissed', 'applying'])
  .meta({ id: 'JobState' });
export type JobState = z.infer<typeof JobState>;

export const Job = z
  .strictObject({
    id: Id,
    sources: z
      .array(
        z.strictObject({
          kind: z.enum(['scheduled', 'search', 'watchlist', 'link', 'text', 'image']),
          url: HttpUrl.optional(),
          site: Text.optional(),
          seenAt: ISODateTime,
          runId: Id.optional(),
        }),
      )
      .min(1),
    company: Text,
    /** → companies/<id>/company.yaml */
    companyId: Id.optional(),
    title: Text,
    location: Text,
    remote: z.enum(['onsite', 'hybrid', 'remote']).optional(),
    workload: z
      .strictObject({
        minPercent: Percent.optional(),
        maxPercent: Percent.optional(),
        text: Text.optional(),
      })
      .refine((w) => inOrder(w.minPercent, w.maxPercent), 'Expected minPercent ≤ maxPercent')
      .optional(),
    seniority: Text.optional(),
    employmentType: Text.optional(),
    contractDuration: Text.optional(),
    postingLanguage: z.union([Lang, LanguageTag]),
    postedAt: ISODate.optional(),
    postedAtConfidence: z.enum(['stated', 'inferred', 'unknown']),
    postedAtNote: Text.optional(),
    deadline: ISODate.optional(),
    /** As stated: "1 March 2027", "by arrangement". */
    startDate: Text.optional(),
    statedSalary: z
      .strictObject({
        min: Amount.optional(),
        max: Amount.optional(),
        currency: Currency,
        period: PayPeriod,
        /** The posting's own words. */
        text: Text,
      })
      .refine((s) => inOrder(s.min, s.max), 'Expected min ≤ max')
      .optional(),
    contact: z
      .strictObject({
        name: Text.optional(),
        role: Text.optional(),
        email: Email.optional(),
        phone: Text.optional(),
      })
      .optional(),
    summary: z.string(),
    responsibilities: z.array(Text),
    requirements: z.array(Text),
    niceToHave: z.array(Text),
    /** As stated: "Zeugnisse", "Notenauszug", "work sample (GitHub link ok)". */
    requiredDocuments: z.array(Text),
    /** Stated hiring steps, if any. */
    applicationProcess: z.array(Text).optional(),
    applyUrl: HttpUrl.optional(),
    applyEmail: Email.optional(),
    /** Spec §7, deduplication. */
    fingerprint: Text,
    duplicateOf: Id.optional(),
    /** Notes the user added at intake ("recruiter said workload can be 50 %"). */
    notes: z.string().optional(),
    state: JobState,
    dismissal: z
      .strictObject({ reason: DismissReason, note: Text.optional(), at: ISODateTime })
      .optional(),
    /** When the full posting archive was taken. */
    archivedAt: ISODateTime.optional(),
    stillOnline: z.strictObject({ checkedAt: ISODateTime, online: z.boolean() }).optional(),
  })
  .meta({ title: 'career-aid job', description: 'jobs/<id>/job.yaml: one posting (spec §5).' });
export type Job = z.infer<typeof Job>;
