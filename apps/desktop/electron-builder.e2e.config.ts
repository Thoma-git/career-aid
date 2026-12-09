// The separate E2E package Playwright drives (M0.7): the release config with the E2E fuses.
// Never released.
import type { Configuration } from 'electron-builder';

import base from './electron-builder.config';
import { E2E_FUSES } from './src/main/fuses';

const config: Configuration = {
  ...base,
  directories: { output: 'release/e2e' },
  electronFuses: E2E_FUSES,
};

export default config;
