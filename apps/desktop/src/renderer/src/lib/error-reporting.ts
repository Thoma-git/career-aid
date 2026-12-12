// Renderer errors go to the main log (spec §3, AGENTS.md logs): where they were caught, the error's
// class and its code, never the message or stack, which can carry profile content.
import type { RENDERER_ERROR_SOURCES } from '../../../main/ipc/router';
import { trpc } from '../trpc';

type Source = (typeof RENDERER_ERROR_SOURCES)[number];

export interface ErrorReport {
  source: Source;
  name: string;
  code?: string;
}

/** The same pattern the main process checks: a word such as "TypeError" or "NOT_FOUND". */
const WORD = /^[A-Za-z][\w.-]{0,63}$/;

const word = (value: unknown): string | undefined =>
  typeof value === 'string' && WORD.test(value) ? value : undefined;

/** What is sent for an error: a tRPC error's code, a DOMException's or errno-style code. */
export function errorReport(source: Source, error: unknown): ErrorReport {
  if (!(error instanceof Error)) return { source, name: 'NonError' };
  const { code, data } = error as { code?: unknown; data?: { code?: unknown } };
  const reportCode = word(data?.code) ?? word(code);
  return {
    source,
    name: word(error.name) ?? 'Error',
    ...(reportCode === undefined ? {} : { code: reportCode }),
  };
}

// StrictMode renders error screens twice; one error is reported once.
const reported = new WeakSet<object>();

export function reportError(source: Source, error: unknown): void {
  if (typeof error === 'object' && error !== null) {
    if (reported.has(error)) return;
    reported.add(error);
  }
  // A failed report has nowhere better to go: reporting it would loop.
  trpc.system.reportError.mutate(errorReport(source, error)).catch(() => undefined);
}

/** Called once at startup: errors nothing else caught. */
export function initErrorReporting(): void {
  window.addEventListener('error', (event) => {
    reportError('window', event.error);
  });
  window.addEventListener('unhandledrejection', (event) => {
    reportError('rejection', event.reason);
  });
}
