/**
 * What the main process logs about an error: its class and errno code, such as "Error ENOENT".
 * Never the message: it can carry paths and profile content (AGENTS.md, logs).
 */
export function errorTag(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  const { code } = error as NodeJS.ErrnoException;
  return typeof code === 'string' ? `${error.name} ${code}` : error.name;
}
