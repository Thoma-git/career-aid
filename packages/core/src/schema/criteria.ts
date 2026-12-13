// What the user is looking for: `profile/criteria.yaml` (spec §5, §8).
import { z } from 'zod';

import { Amount, Currency, inOrder, ISODate, Lang, PayPeriod, Percent, Text } from './shared';

/** The dimensions of the soft fit (spec §8), each scored 0–100 and weighted by the criteria. */
export const SOFT_DIMENSIONS = [
  'skills',
  'interest',
  'growth',
  'workload',
  'commute',
  'company',
  'seniority-fit',
] as const;
export const SoftDimension = z.enum(SOFT_DIMENSIONS).meta({ id: 'SoftDimension' });
export type SoftDimension = z.infer<typeof SoftDimension>;

/** The default weights of spec §8. */
export const DEFAULT_WEIGHTS: Readonly<Record<SoftDimension, number>> = {
  skills: 30,
  interest: 25,
  growth: 15,
  workload: 10,
  commute: 10,
  company: 5,
  'seniority-fit': 5,
};

const weight = z.number().min(0);
/** One weight per dimension; all are present, so a hand edit can't drop one by accident. */
const Weights = z
  .strictObject(
    Object.fromEntries(SOFT_DIMENSIONS.map((d) => [d, weight])) as Record<
      SoftDimension,
      typeof weight
    >,
  )
  .meta({ id: 'Weights' });

const preferAvoid = z.strictObject({ prefer: z.array(Text), avoid: z.array(Text) });

export const Criteria = z
  .strictObject({
    roles: z.array(Text),
    keywords: z.array(Text),
    excludeKeywords: z.array(Text),
    seniority: z.array(z.enum(['student', 'intern', 'junior', 'mid', 'senior'])),
    workload: z
      .strictObject({
        minPercent: Percent,
        maxPercent: Percent,
        /** Above maxPercent, up to this, only for a strong fit (decision 0015). */
        strongFitMaxPercent: Percent.optional(),
      })
      .refine(
        (w) => inOrder(w.minPercent, w.maxPercent, w.strongFitMaxPercent),
        'Expected minPercent ≤ maxPercent ≤ strongFitMaxPercent',
      ),
    location: z.strictObject({
      origin: Text,
      maxCommuteMinutes: z.int().min(0),
      /** Car and bike routing come after v1 (spec open question 6). */
      transport: z.literal('public'),
      remote: z.enum(['no', 'hybrid-ok', 'remote-only', 'any']),
    }),
    languagesSpoken: z.array(Lang),
    salary: z
      .strictObject({
        minimum: Amount,
        currency: Currency,
        period: PayPeriod,
        basis: z.enum(['fte', 'actual']),
      })
      .optional(),
    industries: preferAvoid,
    companies: preferAvoid,
    earliestStart: ISODate.optional(),
    /** The user's own words: "what I'm looking for". */
    freeText: z.string(),
    weights: Weights,
  })
  .meta({
    title: 'career-aid criteria',
    description: 'profile/criteria.yaml: what the user is looking for (spec §5, §8).',
  });
export type Criteria = z.infer<typeof Criteria>;
