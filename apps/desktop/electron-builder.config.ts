// Packaging. M0.4 builds an unpacked folder to check the fuses; M0.11 adds AppImage and deb.
import type { Configuration } from 'electron-builder';

import { E2E_FUSES, RELEASE_FUSES } from './src/main/fuses';

/** `CAREER_AID_BUILD=e2e` builds the separate test package Playwright drives (M0.7). */
const e2e = process.env['CAREER_AID_BUILD'] === 'e2e';

const config: Configuration = {
  appId: 'io.github.thoma-git.career-aid',
  productName: 'career-aid',
  executableName: 'career-aid',
  directories: { output: e2e ? 'release/e2e' : 'release/app' },
  files: ['out/**/*'],
  asar: true,
  electronFuses: e2e ? E2E_FUSES : RELEASE_FUSES,
  linux: { target: 'dir' },
};

export default config;
