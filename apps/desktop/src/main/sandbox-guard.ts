// The Chromium sandbox is never off (spec §3, MUST; decision 0025): with --no-sandbox, which the
// AppImage launcher and Playwright can add by themselves, the app explains and quits.
// The main process has no i18next yet, so this message carries its own English and German text,
// picked by the same rule as the UI's pickLanguage.

import { systemLanguage } from './system-language';

interface Refusal {
  title: string;
  message: string;
}

const TEXT: Record<'en' | 'de', Refusal> = {
  en: {
    title: 'career-aid can’t start without its sandbox',
    message:
      'This system blocks the user namespaces the Chromium sandbox needs, so career-aid was started without it (--no-sandbox). It won’t run unprotected.\n\n' +
      'Install the deb package, which sets up an AppArmor profile, or add a profile for the AppImage as the README explains (Install, Linux).',
  },
  de: {
    title: 'career-aid startet nicht ohne Sandbox',
    message:
      'Dieses System sperrt die User-Namespaces, die die Chromium-Sandbox braucht, darum wurde career-aid ohne sie gestartet (--no-sandbox). Ungeschützt läuft es nicht.\n\n' +
      'Installieren Sie das deb-Paket, das ein AppArmor-Profil einrichtet, oder legen Sie für das AppImage ein Profil an, wie es das README beschreibt (Install, Linux).',
  },
};

/** Chromium switches that turn the sandbox, or part of it, off. */
const SANDBOX_OFF = [
  'no-sandbox',
  'disable-namespace-sandbox',
  'disable-seccomp-filter-sandbox',
  'disable-gpu-sandbox',
];

interface Launch {
  hasSwitch: (name: string) => boolean;
  env: NodeJS.ProcessEnv;
  preferredLanguages: readonly string[];
}

/** The error to show, or null when the sandbox is on. */
export function sandboxRefusal({ hasSwitch, env, preferredLanguages }: Launch): Refusal | null {
  const off = SANDBOX_OFF.some(hasSwitch) || env['ELECTRON_DISABLE_SANDBOX'] !== undefined;
  if (!off) return null;
  return TEXT[systemLanguage(preferredLanguages)];
}
