// Kept apart from core's `errorTag` (same format): electron.vite.config.ts loads this file through
// app-protocol.ts before anything is bundled, where core's sources can't be imported.
/** The errno code (`ENOENT`, `EBUSY` …) of a thrown value, if it has one. */
export function codeOf(error: unknown): string | undefined {
  const code = error instanceof Error ? (error as NodeJS.ErrnoException).code : undefined;
  return typeof code === 'string' ? code : undefined;
}

/**
 * What the main process logs about an error: its class and errno code, such as "Error ENOENT".
 * Never the message: it can carry paths and profile content (AGENTS.md, logs).
 */
export function errorTag(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  const code = codeOf(error);
  return code === undefined ? error.name : `${error.name} ${code}`;
}
