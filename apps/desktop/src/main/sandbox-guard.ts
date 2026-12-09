// The Chromium sandbox is part of the security baseline (spec §3, MUST). electron-builder's AppImage
// launcher adds --no-sandbox by itself where the system blocks user namespaces, so the app checks
// and refuses to run unprotected instead (M0.11). The deb installs an AppArmor profile that allows
// them; the README shows the same for the AppImage.
// The main process has no i18next yet, so this one message carries its own English and German text.

interface Refusal {
  title: string;
  message: string;
}

const TEXT: Record<'en' | 'de', Refusal> = {
  en: {
    title: 'career-aid can’t start without its sandbox',
    message:
      'This system blocks the user namespaces the Chromium sandbox needs, so career-aid was started with --no-sandbox. It won’t run unprotected.\n\n' +
      'Install the deb package, which sets up an AppArmor profile, or add a profile for the AppImage as the README explains (Install, Linux).',
  },
  de: {
    title: 'career-aid startet nicht ohne Sandbox',
    message:
      'Dieses System sperrt die User-Namespaces, die die Chromium-Sandbox braucht, darum wurde career-aid mit --no-sandbox gestartet. Ungeschützt läuft es nicht.\n\n' +
      'Installieren Sie das deb-Paket, das ein AppArmor-Profil einrichtet, oder legen Sie für das AppImage ein Profil an, wie es das README beschreibt (Install, Linux).',
  },
};

/** The error to show, or null when the sandbox is on. */
export function sandboxRefusal(
  hasSwitch: (name: string) => boolean,
  preferredLanguages: readonly string[],
): Refusal | null {
  if (!hasSwitch('no-sandbox')) return null;
  return preferredLanguages[0]?.toLowerCase().startsWith('de') ? TEXT.de : TEXT.en;
}
