// Facts about one employer, shared by its jobs: `companies/<id>/company.yaml` (spec §5, decision 0015).
import { z } from 'zod';

import { HttpUrl, Id, ISODateTime, RelativePath, Text } from './shared';

export const Company = z
  .strictObject({
    id: Id,
    name: Text,
    /** Other names that help deduplication. */
    aliases: z.array(Text),
    website: HttpUrl.optional(),
    /** Relative to the company folder. */
    logoFile: RelativePath.optional(),
    /** A field no source states is absent, and shown as "unknown". */
    facts: z.array(
      z.strictObject({
        field: z.enum(['size', 'founded', 'headquarters', 'industry', 'summary']),
        value: Text,
        source: z.strictObject({
          kind: z.enum(['posting', 'website', 'wikidata', 'user']),
          url: HttpUrl.optional(),
          retrievedAt: ISODateTime,
        }),
      }),
    ),
    /** Also listed in searches/watchlist.yaml (spec §7). */
    watch: z.boolean().optional(),
  })
  .meta({
    title: 'career-aid company',
    description: 'companies/<id>/company.yaml: facts about one employer (spec §5).',
  });
export type Company = z.infer<typeof Company>;
