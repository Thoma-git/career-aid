import { defineConfig } from '@playwright/test';

// E2E tests drive the packaged, E2E-fused app (`pnpm e2e` builds it first). Spec §16, roadmap M0.7.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  outputDir: 'test-results',
  timeout: 30_000,
  forbidOnly: Boolean(process.env['CI']),
  // One app at a time: each test starts its own instance.
  workers: 1,
  reporter: process.env['CI'] ? [['list'], ['github']] : 'list',
});
