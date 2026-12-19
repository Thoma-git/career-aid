/** The errno code (`ENOENT`, `EBUSY` …) of a thrown value, if it has one. */
export function codeOf(error: unknown): string | undefined {
  const code = error instanceof Error ? (error as NodeJS.ErrnoException).code : undefined;
  return typeof code === 'string' ? code : undefined;
}

// One format for every log line about an error, shared with core.
export { errorTag } from '@career-aid/core';
