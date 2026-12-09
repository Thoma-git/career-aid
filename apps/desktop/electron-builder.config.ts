// Packaging (spec §16, decision 0004). `pnpm package` builds an unpacked folder to check the fuses;
// `pnpm dist` and the release workflow build the Linux AppImage and deb (M0.11). Unsigned.
import type { Configuration } from 'electron-builder';

import { RELEASE_FUSES } from './src/main/fuses';

const HOMEPAGE = 'https://github.com/Thoma-git/career-aid';

const config: Configuration = {
  appId: 'io.github.thoma-git.career-aid',
  productName: 'career-aid',
  executableName: 'career-aid',
  // Icons from D.9 live in build/ (electron-builder's default buildResources folder).
  directories: { output: 'release/app' },
  files: ['out/**/*'],
  asar: true,
  electronFuses: RELEASE_FUSES,
  // The pinned Typst CLI with its LICENSE and NOTICE (decision 0006), put there by
  // scripts/fetch-typst; never committed.
  extraResources: [
    { from: 'resources/typst', to: 'typst', filter: ['typst', 'LICENSE', 'NOTICE'] },
  ],
  // The static AppImage runtime needs no FUSE 2 on the host and writes no --no-sandbox into the
  // launcher. Its AppRun still adds --no-sandbox where user namespaces are blocked; the app then
  // refuses to start (src/main/sandbox-guard.ts, decision 0025).
  toolsets: { appimage: '1.0.3' },
  linux: {
    target: 'dir',
    category: 'Office',
    synopsis: 'Local-first job search assistant',
    description: 'A local-first desktop app for one person’s job search.',
    executableArgs: [],
  },
  appImage: { artifactName: '${productName}-${version}-${arch}.${ext}' },
  // The deb installs electron-builder's AppArmor profile (userns for the Chromium sandbox,
  // Ubuntu 24.04+) from its post-install script.
  deb: {
    artifactName: '${productName}_${version}_${arch}.${ext}',
    maintainer: `career-aid contributors <${HOMEPAGE}>`,
    packageCategory: 'utils',
  },
  // desktopName is the Wayland app_id, so the shell links the window to its launcher entry.
  extraMetadata: { homepage: HOMEPAGE, desktopName: 'career-aid.desktop' },
};

export default config;
