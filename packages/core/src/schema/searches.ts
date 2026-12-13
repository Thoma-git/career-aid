// Job intake files under `searches/` (spec §7, decisions 0002, 0009, 0028).
import { z } from 'zod';

import { HttpUrl, Id, ISODateTime, Sha256, Text } from './shared';

/**
 * When a saved search or the watchlist runs: a five-field cron expression for croner (decision 0002)
 * in an IANA time zone. M6 checks the expression with croner itself; this only checks its form.
 */
export const Schedule = z
  .strictObject({
    cron: z
      .string()
      .regex(/^\S+(?:[ \t]+\S+){4}$/, 'Expected five cron fields, e.g. "30 7 * * 1-5"'),
    timeZone: z
      .string()
      .regex(/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/, 'Expected an IANA time zone'),
  })
  .meta({ id: 'Schedule', description: 'Cron expression (five fields) and IANA time zone.' });
export type Schedule = z.infer<typeof Schedule>;

export const SavedSearch = z
  .strictObject({
    id: Id,
    name: Text,
    /** Pre-filled from the criteria; the user edits it. */
    prompt: Text,
    /** Whether the criteria are combined with the prompt. */
    useCriteria: z.boolean(),
    /** Absent: run only by hand. */
    schedule: Schedule.optional(),
    enabled: z.boolean(),
    /** How many recommendations a run picks (default 3). */
    resultsWanted: z.int().min(1).max(50),
    /** Only postings at most this many days old (default 7). */
    freshnessDays: z.int().min(1),
    includeNearMisses: z.boolean(),
  })
  .meta({ id: 'SavedSearch' });

export const SavedSearchesFile = z.strictObject({ searches: z.array(SavedSearch) }).meta({
  title: 'career-aid saved searches',
  description: 'searches/saved.yaml: saved search prompts and their schedules (spec §7).',
});
export type SavedSearchesFile = z.infer<typeof SavedSearchesFile>;

/** Where the watchlist reads a company's postings, detected once (decision 0009). */
const WatchSource = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('ats'),
    ats: z.enum(['greenhouse', 'lever', 'ashby', 'personio', 'recruitee']),
    url: HttpUrl,
  }),
  z.strictObject({ kind: z.literal('json-ld') }),
  z.strictObject({ kind: z.literal('page-text') }),
]);

export const WatchlistFile = z
  .strictObject({
    /** One schedule for the whole watchlist (default: weekdays, once a day). */
    schedule: Schedule,
    enabled: z.boolean(),
    companies: z.array(
      z.strictObject({
        id: Id,
        name: Text,
        /** → companies/<id>/company.yaml */
        companyId: Id.optional(),
        /** The careers page or job board. */
        url: HttpUrl,
        /** Absent until the first check detects it. */
        source: WatchSource.optional(),
      }),
    ),
  })
  .meta({
    title: 'career-aid company watchlist',
    description: 'searches/watchlist.yaml: watched companies and one schedule (spec §7).',
  });
export type WatchlistFile = z.infer<typeof WatchlistFile>;

/** App-written run state, kept apart so checks never rewrite the hand-edited watchlist. */
export const WatchlistState = z
  .strictObject({
    companies: z.array(
      z.strictObject({
        /** The watchlist entry's id. */
        entryId: Id,
        lastCheckedAt: ISODateTime,
        /** Hash of the page's readable text, for page-text sources. */
        pageTextHash: Sha256.optional(),
      }),
    ),
  })
  .meta({
    title: 'career-aid watchlist state',
    description: 'searches/watchlist-state.json: last check per watched company (app-written).',
  });
export type WatchlistState = z.infer<typeof WatchlistState>;

/** A candidate the run looked at but didn't recommend; it may not have become a job. */
const Candidate = z.strictObject({
  jobId: Id.optional(),
  title: Text,
  company: Text,
  url: HttpUrl.optional(),
  /** "80–100 %, outside workload", "posted 2026-10-14, too old". */
  reason: Text,
});

const run = {
  id: Id,
  kind: z.enum(['saved-search', 'on-demand', 'watchlist']),
  savedSearchId: Id.optional(),
  startedAt: ISODateTime,
  finishedAt: ISODateTime.optional(),
  queries: z.array(Text),
  candidatesFound: z.int().min(0),
  recommended: z.array(z.strictObject({ jobId: Id, reason: Text })),
  nearMisses: z.array(Candidate),
  rejected: z.array(Candidate),
};

/** A run that stopped early or failed says why; a completed one has no reason. */
export const RunLog = z
  .discriminatedUnion('result', [
    z.strictObject({ ...run, result: z.literal('completed') }),
    z.strictObject({
      ...run,
      result: z.enum(['stopped', 'failed']),
      stopReason: z.enum(['budget', 'search-quota', 'user', 'error']),
    }),
  ])
  .meta({
    title: 'career-aid search run log',
    description: 'searches/runs/<yyyy-mm-dd>-<run-id>.yaml: what one search run found (spec §7).',
  });
export type RunLog = z.infer<typeof RunLog>;
