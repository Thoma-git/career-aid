// Electron fuses (spec §3, MUST), applied by electron-builder when it packages the app.
// Kept free of imports so electron-builder.config.ts can load it directly.

export const RELEASE_FUSES = {
  runAsNode: false,
  enableCookieEncryption: true,
  enableNodeOptionsEnvironmentVariable: false,
  enableNodeCliInspectArguments: false,
  enableEmbeddedAsarIntegrityValidation: true,
  onlyLoadAppFromAsar: true,
  loadBrowserProcessSpecificV8Snapshot: false,
  grantFileProtocolExtraPrivileges: false,
};

/** The separate E2E build: Playwright's `_electron` needs the inspect arguments. Never released. */
export const E2E_FUSES = { ...RELEASE_FUSES, enableNodeCliInspectArguments: true };
