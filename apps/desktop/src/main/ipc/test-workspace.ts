// A workspace session on InMemoryPlatform for the router and handler tests. Not in the app bundle.
import {
  type FolderPurpose,
  InMemoryPlatform,
  type WorkspaceDeps,
  type WorkspaceSession,
  createDataFolder,
  createWorkspaceSession,
  loadAppConfig,
} from '@career-aid/core';
import { SAMPLE_MANIFEST_FIELDS as FIELDS } from '@career-aid/core/testing';
import { vi } from 'vitest';

import type { RouterDeps } from './router';

export const DEMO_ROOT = '/tmp/career-aid-demo-1';

/** The router's dependencies around a workspace session. */
export const testDeps = (workspace: WorkspaceSession): RouterDeps => ({
  isDev: false,
  appInfo: { version: '1.2.3', platform: 'linux' },
  log: () => undefined,
  workspace,
});

/** `picks` are what the folder picker returns, in order; null once they run out (cancelled). */
export async function testWorkspace(picks: (string | null)[] = []) {
  const platform = new InMemoryPlatform({ now: '2026-12-19T10:15:03Z' });
  const pickFolder = vi.fn<(purpose: FolderPurpose) => Promise<string | null>>(() =>
    Promise.resolve(picks.shift() ?? null),
  );
  const reveal = vi.fn<WorkspaceDeps['reveal']>(() => Promise.resolve(true));
  const showFolder = vi.fn<WorkspaceDeps['showFolder']>(() => Promise.resolve(true));
  const session = createWorkspaceSession({
    platform,
    config: await loadAppConfig(platform),
    appVersion: '0.2.0',
    userName: 'jane',
    pickFolder,
    demo: {
      create: async () => {
        await (await createDataFolder(platform, DEMO_ROOT, FIELDS)).lock.release();
        return DEMO_ROOT;
      },
      discard: (root) => {
        platform.removeTree(root);
        return Promise.resolve();
      },
    },
    log: () => undefined,
    reveal,
    showFolder,
  });
  return { platform, pickFolder, reveal, showFolder, session };
}
