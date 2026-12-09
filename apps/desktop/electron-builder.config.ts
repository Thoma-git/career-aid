// Packaging. M0.4 builds an unpacked folder to check the fuses; M0.11 adds AppImage and deb.
import type { Configuration } from 'electron-builder';

import { RELEASE_FUSES } from './src/main/fuses';

const config: Configuration = {
  appId: 'io.github.thoma-git.career-aid',
  productName: 'career-aid',
  executableName: 'career-aid',
  directories: { output: 'release/app' },
  files: ['out/**/*'],
  asar: true,
  electronFuses: RELEASE_FUSES,
  linux: { target: 'dir' },
};

export default config;
