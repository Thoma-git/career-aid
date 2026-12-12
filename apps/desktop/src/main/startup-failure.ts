// When the main process can't finish starting (the protocol, IPC or the window throws), it shows
// this message and quits. Otherwise it would run on with no window, holding the single-instance
// lock, and every later launch would quit silently. Like sandbox-guard.ts, the main process has
// no i18next yet, so the message carries its own English and German text.

interface StartupFailure {
  title: string;
  message: string;
  logLine: string;
}

const TEXT = {
  en: {
    title: 'career-aid couldn’t start',
    message:
      'Something went wrong while career-aid was starting, so it will close now. Your data hasn’t been changed.\n\n' +
      'Try starting it again. If this keeps happening, reinstall the latest release and report the problem on GitHub (Issues), with the log from a start in a terminal.',
  },
  de: {
    title: 'career-aid konnte nicht starten',
    message:
      'Beim Starten von career-aid ist ein Fehler aufgetreten, darum wird es jetzt geschlossen. Ihre Daten wurden nicht verändert.\n\n' +
      'Starten Sie es noch einmal. Wenn das wieder passiert, installieren Sie die neueste Version und melden Sie das Problem auf GitHub (Issues), mit dem Protokoll eines Starts im Terminal.',
  },
} as const;

export function startupFailure(
  error: unknown,
  preferredLanguages: readonly string[],
): StartupFailure {
  const text = preferredLanguages[0]?.toLowerCase().split('-')[0] === 'de' ? TEXT.de : TEXT.en;
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return { ...text, logLine: `startup failed: ${detail}` };
}
