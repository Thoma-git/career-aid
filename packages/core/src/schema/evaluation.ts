// How well a job fits: `jobs/<id>/evaluation.yaml` (spec §5, §8).
import { z } from 'zod';

import { SoftDimension } from './criteria';
import {
  Amount,
  Currency,
  GeneratedBy,
  HttpUrl,
  Id,
  inOrder,
  ISODateTime,
  PayPeriod,
  Score,
  Text,
} from './shared';

export const FitLabel = z.enum(['strong', 'good', 'partial', 'weak']).meta({ id: 'FitLabel' });
export type FitLabel = z.infer<typeof FitLabel>;

/** A salary range with its sources (spec §8). Never a number without a source. */
export const SalaryEstimate = z
  .strictObject({
    currency: Currency,
    period: PayPeriod,
    basis: z.enum(['fte', 'actual-workload']),
    low: Amount,
    median: Amount,
    high: Amount,
    paymentsPerYear: z.literal([12, 13]).optional(),
    confidence: z.enum(['high', 'medium', 'low', 'insufficient']),
    sources: z.array(
      z.strictObject({
        name: Text,
        url: HttpUrl.optional(),
        note: z.string(),
        retrievedAt: ISODateTime,
      }),
    ),
    /** How the range was derived. */
    reasoning: z.string(),
  })
  .refine((s) => inOrder(s.low, s.median, s.high), 'Expected low ≤ median ≤ high')
  .meta({ id: 'SalaryEstimate' });
export type SalaryEstimate = z.infer<typeof SalaryEstimate>;

export const Evaluation = z
  .strictObject({
    createdAt: ISODateTime,
    ...GeneratedBy.shape,
    /** Compared with the current hashes to show "Re-evaluate" when stale. */
    profileHash: Text,
    criteriaHash: Text,
    hardFilters: z.array(
      z.strictObject({
        criterion: Text,
        result: z.enum(['pass', 'fail', 'unknown']),
        detail: z.string(),
      }),
    ),
    soft: z.array(
      z.strictObject({
        dimension: SoftDimension,
        score: Score,
        rationale: z.string(),
        evidence: z.array(
          z.strictObject({ profileItemId: Id.optional(), postingQuote: Text.optional() }),
        ),
      }),
    ),
    /** Weighted soft score; capped at 40 if any hard filter fails. */
    fitScore: Score,
    fitLabel: FitLabel,
    pros: z.array(Text),
    cons: z.array(Text),
    gaps: z.array(z.strictObject({ requirement: Text, suggestion: Text })),
    /** The requirements coverage table, in two layers (decision 0015). */
    coverage: z.array(
      z.strictObject({
        requirement: Text,
        layer: z.enum(['required', 'preferred']),
        status: z.enum(['covered', 'partly', 'missing']),
        evidence: z.array(z.strictObject({ profileItemId: Id.optional(), note: Text.optional() })),
      }),
    ),
    salary: SalaryEstimate.optional(),
  })
  .meta({
    title: 'career-aid evaluation',
    description: 'jobs/<id>/evaluation.yaml: fit, coverage and salary for one job (spec §5, §8).',
  });
export type Evaluation = z.infer<typeof Evaluation>;
