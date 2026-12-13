// One AI call in the cost log `usage/<yyyy-mm>.jsonl`, one JSON object per line (spec §14).
// Ids, counts and costs only: never a prompt, profile content or a key.
import { z } from 'zod';

import { Amount, Currency, Id, ISODateTime, Text } from './shared';

const count = z.int().min(0);

export const UsageLine = z
  .strictObject({
    at: ISODateTime,
    provider: Text,
    model: Text,
    skill: Text,
    tier: z.enum(['fast', 'strong']).optional(),
    /** True for a local model (spec §14): no cost, nothing left the device. */
    local: z.boolean(),
    inputTokens: count,
    outputTokens: count,
    /** Searches billed by the provider's built-in search tool. */
    builtInSearches: count,
    /** From the price table; 0 for local models. */
    estimatedCost: Amount,
    currency: Currency,
    /** The job, application or run the call was for, if any. */
    jobId: Id.optional(),
    applicationId: Id.optional(),
    runId: Id.optional(),
  })
  .meta({
    title: 'career-aid usage line',
    description:
      'One line of usage/<yyyy-mm>.jsonl: one AI call and its estimated cost (spec §14).',
  });
export type UsageLine = z.infer<typeof UsageLine>;
