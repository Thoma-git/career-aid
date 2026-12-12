import type { TRPCError } from '@trpc/server';

import { errorTag } from '../error-tag';

/**
 * One log line's worth of a failed IPC call: the tRPC code and, for an internal error, the
 * class and errno code of its cause. Never a message: it can carry paths and profile content.
 */
export function errorSummary(error: TRPCError): string {
  if (error.code !== 'INTERNAL_SERVER_ERROR' || !(error.cause instanceof Error)) return error.code;
  return `${error.code} (${errorTag(error.cause)})`;
}
