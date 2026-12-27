// The queries of the criteria and the writing style (decision 0048); a change signal marks them stale.
import type { CriteriaReadResult, WritingStyleReadResult } from '@career-aid/core';
import { queryOptions } from '@tanstack/react-query';

import { trpc } from '@/trpc';

export const criteriaQuery = (root: string) =>
  queryOptions({
    queryKey: ['criteria', root],
    queryFn: (): Promise<CriteriaReadResult> => trpc.criteria.get.query(),
  });

export const writingStyleQuery = (root: string) =>
  queryOptions({
    queryKey: ['writing-style', root],
    queryFn: (): Promise<WritingStyleReadResult> => trpc.writingStyle.get.query(),
  });
