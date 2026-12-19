/**
 * What a log line says about an error: its class and code, such as "Error ENOENT" or
 * "FileError io". Never the message: it can carry paths and profile content (AGENTS.md, logs).
 */
export function errorTag(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? `${error.name} ${code}` : error.name;
}
